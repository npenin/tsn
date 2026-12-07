/**
 * Main entry point for the dynamic compiler.
 * 
 * This demonstrates the extensible compiler architecture with:
 * - Dynamic plugin loading for expressions (existing system)
 * - Statement plugins for control flow
 * - Semantic analyzers for ownership/lifetime
 * - Multi-target code generation
 */

// Extension system
import
{
    BaseExtension,
    MathExtension,
    LogicExtension,
    CoreStatementsExtension,
    TypeScriptExtension,
    createLLVMExtension,
    JavaScriptExtension,
    type ExtensionPreset
} from './extensions/index.js';

// Compiler system
import
{
    Compiler,
    CompilationTarget,
    type Extension,
    ExtensionLoader,
    ImportResolverAnalyzer,
    type NativeRuntime,
} from './compiler/index.js';
import { boxSignatures } from './compiler/llvm/box-storage.js';
import { DynamicExtensionLoader } from './shared/extension-loader-node.js';


import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { collectorFiles, useCollectorAllocator } from './shared/gc.js';
import { compileCached } from './shared/object-cache.js';
import { findJSValueMixes } from './compiler/llvm/jsvalue-check.js';
import { buildImportGraph, formatAnalysisError, llvmSerialize, Parser, renderImportTree } from './index.js';
import type { LLVMIRModule, LLVMIRType } from './llvm-adapter/llvm-ir-ast.js';
import type { PipelineRunResult } from './pipeline/types.js';
import { libraryLinkFlags } from './ffi/library-modules.js';
import type { JavaScriptOutput } from './compiler/javascript/source-map.js';
import type { CompiledModuleInfo } from './compiler/semantic/plugins/resolve-import/root.js';
// import { llvmSerialize, type LLVMIRModule, type LLVMIRType } from './llvm-adapter/llvm-ir-ast.js';
// import type { LLVMOutput } from './compiler/llvm/index.js';


// ============================================================================
// CLI Argument Parsing
// ============================================================================

interface CLIOptions
{
    source?: string;
    output?: string;
    target: CompilationTarget;
    /** what the output runs on (`--arch`); without it the LLVM backend writes IR (`-r` builds for this machine) */
    arch?: TargetArch;
    runtime?: NativeRuntime;
    optimize?: boolean;
    /** native output: use the garbage collector (the default with the libc runtime) */
    gc?: boolean;
    /** reuse the object files of the runtime modules from earlier builds (the default) */
    cache?: boolean;
    /** list where a JSValue and a `ptr` meet without a conversion */
    checkValues?: boolean;
    debug?: boolean;
    /** write one relocatable object (no `main`, no executable) that C links against */
    object?: boolean;
    /** with `object`: refuse code that needs the JS runtime (strings, arrays, objects, closures, the collector) */
    freestanding?: boolean;
    extensions: string[];
    run?: boolean;
    configPath?: string;
    preset: ExtensionPreset;
    importTree?: boolean;
    loader?: ExtensionLoader<any>
}

/** `any` runs anywhere: WebAssembly for the LLVM backend, JavaScript as it is */
type TargetArch = 'any' | 'x64' | 'arm64' | 'wasm32';

const architectures: TargetArch[] = ['any', 'x64', 'arm64', 'wasm32'];

/** the clang / llc target of `--arch wasm32`: what Emscripten links (32 bit pointers) */
const wasm32Triple = 'wasm32-unknown-emscripten';

function parseArgs(args: string[]): CLIOptions
{
    const options: CLIOptions = {
        target: CompilationTarget.LLVM_IR,
        extensions: [],
        preset: 'none',
    };

    for (let i = 0; i < args.length; i++)
    {
        const arg = args[i]!;

        if (arg === '-o' || arg === '--output')
        {
            const nextArg = args[++i];
            if (nextArg !== undefined)
            {
                options.output = nextArg;
            }
        } else if (arg === '-t' || arg === '--target')
        {
            const target = args[++i] as CompilationTarget;
            if (Object.values(CompilationTarget).includes(target))
            {
                options.target = target;
            } else
            {
                console.error(`Unknown target: ${target}`);
                console.error(`Available: ${Object.values(CompilationTarget).join(', ')}`);
                process.exit(1);
            }
        } else if (arg === '--arch')
        {
            const arch = args[++i] as TargetArch;
            if (architectures.includes(arch))
                options.arch = arch;
            else
            {
                console.error(`Unknown architecture: ${arch}`);
                console.error(`Available: ${architectures.join(', ')}`);
                process.exit(1);
            }
        } else if (arg === '--runtime')
        {
            const runtime = args[++i];
            if (runtime === 'libc' || runtime === 'musl')
                options.runtime = runtime;
            else
            {
                console.error(`Unknown runtime: ${runtime}`);
                console.error('Available: libc, musl');
                process.exit(1);
            }
        } else if (arg === '--no-gc')
        {
            options.gc = false;
        } else if (arg === '--check-values')
        {
            options.checkValues = true;
        } else if (arg === '--no-cache')
        {
            options.cache = false;
        } else if (arg === '-O' || arg === '--optimize')
        {
            options.optimize = true;
        } else if (arg === '--object')
        {
            options.object = true;
        } else if (arg === '--freestanding')
        {
            options.freestanding = true;
            options.object = true;
        } else if (arg === '-g' || arg === '--debug')
        {
            options.debug = true;
        } else if (arg === '-e' || arg === '--extension')
        {
            options.extensions.push(args[++i]!);
        } else if (arg === '-c' || arg === '--config')
        {
            const configArg = args[++i];
            if (configArg !== undefined)
            {
                options.configPath = configArg;
            }
        } else if (arg === '-p' || arg === '--preset')
        {
            const preset = args[++i] as ExtensionPreset;
            if (['none', 'minimal', 'basic', 'full'].includes(preset))
            {
                options.preset = preset;
            } else
            {
                console.error(`Unknown preset: ${preset}`);
                console.error(`Available: none, minimal, basic, full`);
                process.exit(1);
            }
        } else if (arg === '-r' || arg === '--run')
        {
            options.run = true;
        } else if (arg === '--import-tree' || arg === '--cycle-tree')
        {
            options.importTree = true;
        } else if (arg === '-h' || arg === '--help')
        {
            printHelp();
            process.exit(0);
        } else if (!arg.startsWith('-'))
        {
            options.source = arg;
        }
    }

    const unsupported = unsupportedArch(options);
    if (unsupported)
    {
        console.error(unsupported);
        process.exit(1);
    }

    return options;
}

function unsupportedArch(options: CLIOptions): string | undefined
{
    if (options.target === CompilationTarget.JavaScript && options.arch && options.arch !== 'any')
        return `${options.target} only supports --arch any`;
    if (options.target === CompilationTarget.LLVM_IR && options.arch === 'any' && options.run)
        return '-r cannot run WebAssembly (--arch any): build it and load it from a host';
    if (options.arch === 'wasm32' && !options.object)
        return '--arch wasm32 builds objects only for now: add --object (wasm-ld or Emscripten links them)';
    if (options.arch === 'wasm32' && options.run)
        return '-r cannot run WebAssembly (--arch wasm32)';
    return undefined;
}

function printHelp(): void
{
    console.log(`
Dynamic Compiler - Extensible Language Compiler

Usage: compiler [options] <input>

Options:
  -o, --output <file>     Output file path
  -t, --target <target>   Backend extension (compiler/llvm, compiler/javascript)
      --arch <arch>       What the output runs on (any, x64, arm64; wasm32 with --object)
      --runtime <runtime> Native runtime for executable targets (libc, musl)
  -O, --optimize          Optimize native output (whole program, link time)
      --no-gc             Native output without the garbage collector (nothing is ever freed)
      --no-cache          Recompile the runtime modules instead of reusing their object files
      --check-values      List where a JSValue and a ptr meet without a conversion
  -g, --debug             Include debug information
  -p, --preset <preset>   Extension preset (none, minimal, basic, full)
  -e, --extension <path>  Load additional extension from path
  -c, --config <file>     Load configuration file
  -r, --run               Run the compiled executable
      --import-tree       Show the import dependency tree and detect cycles
  -h, --help              Show this help message

Targets:
  compiler/llvm        - LLVM backend (default)
  compiler/javascript  - JavaScript modules and .d.ts declarations

Architectures:
  (none)   - compiler/llvm writes LLVM IR; -r builds and runs for this machine
  any      - compiler/llvm: WebAssembly (wasm64; the C functions it uses are imports from "env")
             compiler/javascript: the only value
  x64      - compiler/llvm: native x86_64 executable
  arm64    - compiler/llvm: native ARM64 executable

Extension Presets:
  none     - No extensions (parser recognizes nothing)
  minimal  - Base only (numbers, strings, identifiers, parenthesis)
  basic    - Base + math + core statements
  full     - All extensions (default)

Examples:
  compiler input.src -o output
  compiler input.src --arch arm64 -o program
  compiler input.src --arch any -o program.wasm
  compiler input.src -t compiler/javascript -o output.js
  compiler input.src -p minimal -e ./my-extension.js
  compiler input.src -e ./my-extension.js -r
`);
}

// ============================================================================
// Extension Presets
// ============================================================================

function loadExtensionPreset(preset: ExtensionPreset, loader: ExtensionLoader<any>): void
{
    switch (preset)
    {
        case 'none':
            // No extensions loaded - parser will not recognize anything
            break;

        case 'minimal':
            loader.registerExtension(BaseExtension);
            break;

        case 'basic':
            loader.registerExtension(BaseExtension);
            loader.registerExtension(MathExtension);
            loader.registerExtension(CoreStatementsExtension);
            break;

        case 'full':
            loader.registerExtension(BaseExtension);
            loader.registerExtension(MathExtension);
            loader.registerExtension(LogicExtension);
            loader.registerExtension(CoreStatementsExtension);
            loader.registerExtension(TypeScriptExtension);
            break;
    }
}

// ============================================================================
// Compilation Pipeline
// ============================================================================

async function runPipeline(source: string, options: CLIOptions): Promise<void>
{
    console.log('Starting compilation...');
    console.log(`Target: ${options.target}`);
    console.log(`Extension preset: ${options.preset}`);
    const loader = new DynamicExtensionLoader();

    // Load extension preset
    loadExtensionPreset(options.preset, loader);

    options.loader = loader;

    // Load extensions from config if provided
    if (options.configPath)
    {
        const results = await loader.loadFromConfig(options.configPath);
        for (const result of results)
        {
            if (result.success)
            {
                console.log(`Loaded extension: ${result.path}`);
            } else
            {
                console.error(`Failed to load extension: ${result.error}`);
            }
        }
    }

    // Load CLI extensions
    if (options.extensions.length > 0)
    {
        const results = await loader.loadFromCLI(options.extensions);
        for (const result of results)
        {
            if (result.success)
            {
                console.log(`Loaded extension: ${result.path}`);
            } else
            {
                console.error(`Failed to load extension: ${result.error}`);
            }
        }
    }

    const results = await loader.loadExtension(options.target);
    if (results.success)
    {
        console.log(`Loaded extension: ${results.path}`);
    } else
    {
        console.error(`Failed to load extension: ${results.error}`);
    }

    // Create compiler instance
    const compiler = new Compiler({
        ...loader.options,
        ...options,
        ...(options.arch === 'wasm32' ? { pointerBytes: 4, cTarget: wasm32Triple } : {}),
        outputPath: options.output,
    });

    const parser = new Parser(compiler.options);
    loader.registerPlugin(parser);

    compiler.options.loader.initializeOptions(compiler.options);

    //TODO move the compiler options building elsewhere so we don't have to instantiate a compiler to get options
    const result = ImportResolverAnalyzer.importModule(path.resolve(compiler.options.source), compiler.options);

    // Compile
    // const baseDir = options.input ? path.dirname(options.input) : process.cwd();
    // const result = compiler.compile(source, path.resolve(options.source!));


    // Report warnings
    for (const warning of result.diagnostics)
    {
        console.warn(formatAnalysisError(warning, compiler.options));
    }

    // Check for errors
    if (!result.success)
    {
        process.exit(1);
    }

    console.log('Compilation successful!');

    // Handle output based on target
    const compiledModules = compiler.options.compiledModules;

    // parameters and results of the program's functions are held boxed: one pass over all the modules, before any is written
    if (options.target === CompilationTarget.LLVM_IR)
    {
        const root = path.resolve(options.source!);
        const program = [{ source: root, ir: result.output!.ir as LLVMIRModule }];
        for (const [modulePath, module] of compiledModules ?? [])
            if (path.resolve(modulePath) !== root && module.success && module.output?.ir)
                program.push({ source: modulePath, ir: module.output.ir as LLVMIRModule });
        boxSignatures(program);
        if (options.checkValues)
            for (const { source, ir } of program)
                for (const mix of findJSValueMixes(ir))
                    console.log(`JSValue mix: ${path.relative(process.cwd(), source)} ${mix.in}: ${mix.what}${mix.of ? ` of ${mix.of}` : ''} expects ${mix.expected}`);
    }

    switch (options.target)
    {
        case CompilationTarget.LLVM_IR:
            if (options.object)
                await handleObjectOutput(result.output!.ir! as LLVMIRModule, options, compiledModules as Map<string, PipelineRunResult<{ ir: LLVMIRModule }>>);
            else if (options.run || options.arch)
                await handleNativeOutput(result.output!.ir! as LLVMIRModule, options, compiledModules as Map<string, PipelineRunResult<{ ir: LLVMIRModule }>>);
            else
                await handleLLVMOutput(result.output!.ir as LLVMIRModule, options, compiledModules as Map<string, PipelineRunResult<{ ir: LLVMIRModule }>>);
            break;
        case CompilationTarget.JavaScript:
            await handleJavaScriptOutput(
                result.output!.generated as JavaScriptOutput,
                options,
                compiledModules as Map<string, PipelineRunResult<CompiledModuleInfo<unknown>>> ?? new Map()
            );
            break;
    }
}

async function handleJavaScriptOutput(output: JavaScriptOutput, options: CLIOptions, modules: Map<string, PipelineRunResult<CompiledModuleInfo<unknown>>>): Promise<void>
{
    const sourcePath = path.resolve(options.source!);
    const rootOutput = options.output ?? path.join(path.dirname(sourcePath), `${path.parse(sourcePath).name}.js`);
    await writeJavaScriptOutput(rootOutput, output);

    const sourceDirectory = path.dirname(sourcePath);
    for (const [modulePath, module] of modules)
    {
        if (path.resolve(modulePath) === sourcePath || !module.success || !module.output?.generated)
            continue;
        const relative = path.relative(sourceDirectory, modulePath);
        const moduleOutput = path.join(path.dirname(rootOutput), path.parse(relative).dir, `${path.parse(relative).name}.js`);
        await writeJavaScriptOutput(moduleOutput, module.output.generated as JavaScriptOutput);
    }
}

async function writeJavaScriptOutput(outputPath: string, output: JavaScriptOutput): Promise<void>
{
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    const sourceMapPath = `${outputPath}.map`;
    const code = `${output.code}${output.code.endsWith('\n') ? '' : '\n'}//# sourceMappingURL=${path.basename(sourceMapPath)}`;
    await fs.writeFile(outputPath, code);
    await fs.writeFile(sourceMapPath, serializeJavaScriptSourceMap(output.sourceMap, outputPath));
    const declarationPath = outputPath.replace(/\.(?:mjs|cjs|js)$/i, '') + '.d.ts';
    const declarationMapPath = `${declarationPath}.map`;
    const declaration = `${output.declaration}${output.declaration.endsWith('\n') ? '' : '\n'}//# sourceMappingURL=${path.basename(declarationMapPath)}`;
    await fs.writeFile(declarationPath, declaration);
    await fs.writeFile(declarationMapPath, serializeJavaScriptSourceMap(output.declarationMap, declarationPath));
    console.log(`Generated: ${outputPath}`);
    console.log(`Generated: ${sourceMapPath}`);
    console.log(`Generated: ${declarationPath}`);
    console.log(`Generated: ${declarationMapPath}`);
}

function serializeJavaScriptSourceMap(sourceMap: JavaScriptOutput['sourceMap'], outputPath: string): string
{
    const sources = sourceMap.sources.map(source =>
    {
        const sourcePath = path.isAbsolute(source) ? source : path.resolve(source);
        return path.relative(path.dirname(outputPath), sourcePath).split(path.sep).join('/') || path.basename(sourcePath);
    });
    return JSON.stringify({
        version: sourceMap.version,
        file: path.basename(outputPath),
        sourceRoot: '',
        sources,
        names: sourceMap.names,
        mappings: sourceMap.mappings,
    });
}

async function handleLLVMOutput(ir: LLVMIRModule, options: CLIOptions, modules: Map<string, PipelineRunResult<{ ir: LLVMIRModule }>>): Promise<void>
{
    const outputPath = options.output ?? 'out.ll';
    const serialized = llvmSerialize(ir, options.loader!);
    if (!serialized.success)
    {
        console.error(`Serialization failed: ${serialized.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
        return;
    }
    await fs.writeFile(outputPath, serialized.output!);
    console.log(`Generated: ${outputPath}`);

    if (modules.size > 0)
    {
        const outputDir = path.dirname(outputPath);
        const modulePaths = writeModuleOutputs(modules, options.loader!, outputDir, options.source);
        for (const modulePath of modulePaths)
        {
            console.log(`Generated module: ${modulePath}`);
        }
    }
}

async function handleNativeOutput(ir: LLVMIRModule, options: CLIOptions, modules: Map<string, PipelineRunResult<{ ir: LLVMIRModule }>>): Promise<void>
{
    const wasm = options.arch === 'any';
    const exeFile = options.output ?? (wasm ? 'out.wasm' : 'a.out');

    // Write IR
    const serialized = llvmSerialize(ir, options.loader!);
    if (!serialized.success)
    {
        console.error(`Serialization failed: ${serialized.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
        return;
    }

    const targetArch = options.arch === 'x64' || options.arch === 'arm64' ? options.arch : os.arch();
    const cross = !wasm && targetArch !== os.arch();
    const arch = targetArch === 'arm64' ? 'arm64' : 'x86_64';
    // (`-arch` on macOS: a bare `--target` finds no SDK for the other architecture)
    const crossFlags = (triple: string): string => !cross ? '' : os.platform() === 'darwin' ? ` -arch ${arch}` : ` --target=${triple}`;
    const runtime = options.runtime ?? 'libc';
    if (wasm && (options.runtime || libraryLinkFlags(modules.keys()).length > 0))
        throw new Error('WebAssembly output links no C runtime or library: its C functions are imports from "env".');
    if (runtime === 'musl' && os.platform() !== 'linux')
        throw new Error('The musl runtime is supported only when linking on a Linux host.');
    // (64 bit: a slot is a 64 bit word kept in a pointer, and the layouts count 8 byte pointers)
    const triple = wasm ? 'wasm64-unknown-unknown'
        : runtime === 'musl'
        ? `${arch}-unknown-linux-musl`
        : os.platform() === 'darwin'
            ? `${arch}-apple-macos`
            : `${arch}-unknown-linux-gnu`;

    // Intermediates are private to this invocation: concurrent builds may share a working directory
    const buildDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tsn-build-'));
    const llFile = path.join(buildDir, 'out.ll');
    const objFile = path.join(buildDir, 'out.o');
    // bdwgc is not built for musl yet
    const collector = !wasm && options.gc !== false && runtime !== 'musl' ? collectorFiles(targetArch) : undefined;
    const allocating = (llvm: string): string => collector ? useCollectorAllocator(llvm) : llvm;
    await fs.writeFile(llFile, allocating(serialized.output!));

    // Write imported modules
    const modulePathOfFile = new Map<string, string>();
    const moduleLlFiles = writeModuleOutputs(modules, options.loader!, buildDir, options.source, modulePathOfFile);
    if (collector)
        for (const moduleLl of moduleLlFiles)
            await fs.writeFile(moduleLl, allocating(await fs.readFile(moduleLl, 'utf8')));

    // Mach-O runs the module initialisers in link order (priorities only count inside one object): dependencies first, root module last
    const rootPath = options.source ? path.resolve(options.source) : undefined;
    const moduleOrder: string[] = [];
    const visitedModules = new Set<string>();
    const visitModule = (modulePath: string): void =>
    {
        if (visitedModules.has(modulePath))
            return;
        visitedModules.add(modulePath);
        const imports = (modules.get(modulePath)?.output as { imports?: unknown } | undefined)?.imports as Record<string, { resolvedPath: string; imports: { typeOnly?: boolean }[] }> | undefined;
        for (const info of Object.values(imports ?? {}))
            if (info.imports.length === 0 || info.imports.some(specifier => !specifier.typeOnly))
                visitModule(info.resolvedPath);
        moduleOrder.push(modulePath);
    };
    // runtime modules the program never imports by name (the string runtime, ...) go first
    for (const modulePath of modulePathOfFile.values())
        if (path.resolve(modulePath) !== rootPath && /\/ecmascript-base\//.test(modulePath))
            visitModule(modulePath);
    for (const modulePath of modulePathOfFile.values())
        visitModule(modulePath);

    // `-O`: every module becomes bitcode and the link optimizes the whole program, so calls into the runtime (boxing, ...)
    // are inlined across modules. `musl-gcc` cannot link bitcode, so there each module is only optimized on its own.
    // (whole-program LTO miscompiles the self-hosted compiler today, see SELF_HOST_DONE.md: it is opt-in with TSN_LTO=1)
    const lto = !!options.optimize && runtime !== 'musl' && process.env.TSN_LTO === '1';
    const clangApart = !!options.optimize && !lto && runtime !== 'musl';
    const compileTool = lto || clangApart ? 'clang' : 'llc';
    const compileOptions = lto || clangApart
        ? `-c -O2 ${lto ? '-flto ' : ''}-Wno-override-module --target=${triple}`
        : `${options.optimize ? '-O2 ' : ''}-filetype=obj -mtriple=${triple}`;
    // The link merges the modules into one: their initialisers then run by priority, which counts in compile order, not in dependency order.
    // Renumber them by rank in the link order (the root module, compiled apart, comes last).
    if (lto || wasm)
    {
        const rankOfFile = new Map<string, number>();
        for (const moduleLl of moduleLlFiles)
            rankOfFile.set(moduleLl, Math.max(0, moduleOrder.indexOf(modulePathOfFile.get(moduleLl)!)));
        const renumber = async (file: string, rank: number): Promise<void> =>
        {
            const text = await fs.readFile(file, 'utf8');
            const priorities = [...text.matchAll(/\{ i32 (\d+), void \(\)\* @/g)].map(match => Number(match[1]));
            if (priorities.length === 0)
                return;
            const first = Math.min(...priorities);
            await fs.writeFile(file, text.replace(/\{ i32 (\d+), void \(\)\* @/g, (_, priority) => `{ i32 ${rank * 1000 + Number(priority) - first}, void ()* @`));
        };
        for (const [moduleLl, rank] of rankOfFile)
            await renumber(moduleLl, rank + 1);
        await renumber(llFile, moduleOrder.length + 2);
    }
    const compileObject = async (source: string, object: string): Promise<number> =>
    {
        await inlineMarkedFunctions(source);
        return runCommand(`${compileTool} ${compileOptions} "${source}" -o "${object}"`);
    };

    console.log('Compiling to object file...');
    await compileObject(llFile, objFile);

    const moduleObjFiles: string[] = [];
    for (const moduleLl of moduleLlFiles)
    {
        const moduleObj = moduleLl.replace(/\.ll$/i, '.o');
        moduleObjFiles.push(moduleObj);
        // only the runtime is cached: the program's own modules change from build to build
        if (options.cache !== false && /\/ecmascript-base\//.test(modulePathOfFile.get(moduleLl)!))
            await compileCached({ tool: compileTool, options: compileOptions, inputs: [moduleLl], output: moduleObj, compile: () => compileObject(moduleLl, moduleObj) });
        else
            await compileObject(moduleLl, moduleObj);
    }

    // Link with clang
    console.log('Linking...');
    const objectOfModule = new Map<string, string>();
    for (let i = 0; i < moduleObjFiles.length; i++)
        objectOfModule.set(modulePathOfFile.get(moduleLlFiles[i]!)!, moduleObjFiles[i]!);
    const orderedObjects = moduleOrder.map(modulePath => objectOfModule.get(modulePath)).filter((object): object is string => object !== undefined);
    const allObjects = [...orderedObjects, objFile].map(object => `"${object}"`).join(' ');
    const linker = runtime === 'musl' ? 'musl-gcc' : `clang${crossFlags(triple)}`;
    let collecting = '';
    if (collector)
    {
        const shim = path.join(buildDir, 'gc-shim.o');
        const shimOptions = `-c -O2${crossFlags(triple)}`;
        const compileShim = (): Promise<number> => runCommand(`clang ${shimOptions} -I"${collector.include}" "${collector.shim}" -o "${shim}"`);
        if (options.cache !== false)
        {
            const headers = (await fs.readdir(collector.include, { recursive: true })).filter(name => name.endsWith('.h')).sort();
            await compileCached({ tool: 'clang', options: shimOptions, inputs: [collector.shim, ...headers.map(name => path.join(collector.include, name))], output: shim, compile: compileShim });
        }
        else
            await compileShim();
        collecting = ` "${shim}" "${collector.library}"`;
    }
    // the libraries the program imports (`lib:name`)
    const libraries = libraryLinkFlags(modules.keys()).map(flags => ` ${flags}`).join('');
    if (wasm)
        await runCommand(`wasm-ld -mwasm64 --no-entry --export=main --export-memory --allow-undefined ${allObjects} -o ${exeFile}`);
    else
        await runCommand(`${linker} ${lto ? '-O2 -flto ' : ''}${allObjects}${collecting}${libraries} -o ${exeFile}`);

    // Reached only on success: a failed build leaves its intermediates for inspection
    if (process.env.TSN_KEEP !== '1')
        await fs.rm(buildDir, { recursive: true, force: true });

    console.log(`Generated ${wasm ? 'WebAssembly' : 'executable'}: ${exeFile}`);

    // Run if requested
    if (options.run)
    {
        console.log('\nRunning:');
        const exitCode = await runCommand(`./${exeFile}`);
        console.log(`\nExit code: ${exitCode}`);
    }
}

/**
 * `--object`: the program's modules become one relocatable object (`ld -r`) with no `main`, for a C program to link.
 * `--freestanding` leaves the runtime modules out and fails when the program uses any symbol they define.
 */
async function handleObjectOutput(ir: LLVMIRModule, options: CLIOptions, modules: Map<string, PipelineRunResult<{ ir: LLVMIRModule }>>): Promise<void>
{
    const objectFile = options.output ?? 'out.o';
    const serialized = llvmSerialize(ir, options.loader!);
    if (!serialized.success)
        throw new Error(`Serialization failed: ${serialized.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);

    const arch = (options.arch === 'x64' ? 'x86_64' : options.arch === 'arm64' ? 'arm64' : os.arch() === 'arm64' ? 'arm64' : 'x86_64');
    const triple = options.arch === 'wasm32' ? wasm32Triple
        : options.arch === 'any' ? 'wasm64-unknown-unknown'
            : os.platform() === 'darwin' ? `${arch}-apple-macos` : `${arch}-unknown-linux-gnu`;

    const buildDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tsn-object-'));
    const rootLl = path.join(buildDir, 'out.ll');
    await fs.writeFile(rootLl, serialized.output!);
    const modulePathOfFile = new Map<string, string>();
    const moduleLls = writeModuleOutputs(modules, options.loader!, buildDir, options.source, modulePathOfFile);
    const isRuntime = (file: string): boolean => /\/ecmascript-base\//.test(modulePathOfFile.get(file) ?? '');
    const programLls = [rootLl, ...moduleLls.filter(file => !isRuntime(file))];
    const runtimeLls = moduleLls.filter(isRuntime);

    if (options.freestanding)
    {
        const defined = new Set<string>();
        for (const file of runtimeLls)
            for (const match of (await fs.readFile(file, 'utf8')).matchAll(/^(?:define|@)[^\n@]*@("[^"]+"|[\w.$-]+)/gm))
                defined.add(match[1]!);
        for (const file of programLls)
        {
            const text = await fs.readFile(file, 'utf8');
            for (const match of text.matchAll(/@("[^"]+"|[\w.$-]+)/g))
                if (defined.has(match[1]!))
                {
                    await fs.rm(buildDir, { recursive: true, force: true });
                    const owner = file === rootLl ? options.source : modulePathOfFile.get(file);
                    throw new Error(`Cannot build ${path.basename(options.source ?? 'module')} freestanding: ${path.relative(process.cwd(), owner ?? '')} needs the JS runtime (${match[1]!.replace(/"/g, '')})`);
                }
        }
    }

    const compile = async (file: string): Promise<string> =>
    {
        const object = file.replace(/\.ll$/i, '.o');
        await inlineMarkedFunctions(file);
        const code = await runCommand(`llc ${options.optimize ? '-O2 ' : ''}-filetype=obj -relocation-model=pic -mtriple=${triple} "${file}" -o "${object}"`);
        if (code !== 0)
            throw new Error(`llc failed on ${file}`);
        return object;
    };
    const objects: string[] = [];
    for (const file of options.freestanding ? programLls : [...runtimeLls, ...programLls])
        objects.push(await compile(file));
    // (a WebAssembly object is joined by wasm-ld, which the system `ld` does not read)
    const code = await runCommand(`${options.arch === 'wasm32' || options.arch === 'any' ? 'wasm-ld' : 'ld'} -r ${objects.map(object => `"${object}"`).join(' ')} -o "${objectFile}"`);
    if (code !== 0)
        throw new Error('ld -r failed');
    if (process.env.TSN_KEEP !== '1')
        await fs.rm(buildDir, { recursive: true, force: true });
    console.log(`Generated object: ${objectFile}`);
}

function writeModuleOutputs(
    modules: Map<string, PipelineRunResult<{ ir: LLVMIRModule }>>,
    loader: ExtensionLoader<LLVMIRType>,
    outputDir: string,
    rootModulePath?: string,
    modulePathOfFile?: Map<string, string>,
): string[]
{
    const outputs: string[] = [];
    const resolvedRootPath = rootModulePath ? path.resolve(rootModulePath) : undefined;
    for (const [modulePath, module] of modules)
    {
        if (resolvedRootPath && path.resolve(modulePath) === resolvedRootPath)
            continue;
        if (!module.success)
            continue;
        if (!module.output?.ir)
            continue;
        const relative = path.relative(process.cwd(), modulePath);
        const parsedRelative = path.parse(relative);
        const safeName = path.join(parsedRelative.dir, parsedRelative.name).split(path.sep).join('_');
        const moduleOutputPath = path.join(outputDir, `${safeName}.ll`);
        outputs.push(moduleOutputPath);
        modulePathOfFile?.set(moduleOutputPath, modulePath);
        const serialized = llvmSerialize(module.output.ir, loader);
        if (!serialized.success)
        {
            console.error(`Failed to serialize module ${modulePath}: ${serialized.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            continue;
        }
        fsSync.writeFileSync(moduleOutputPath, serialized.output!);
    }
    return outputs;
}

/**
 * `inline function`: the module marks it `alwaysinline`; `llc` runs no inliner, so LLVM's `opt` does it first
 * (without `opt` the calls stay calls, which gives the same results).
 */
async function inlineMarkedFunctions(file: string): Promise<void>
{
    if (!(await fs.readFile(file, 'utf8')).includes('alwaysinline'))
        return;
    await runCommand(`opt -passes=always-inline -S "${file}" -o "${file}"`).catch(() => undefined);
}

function runCommand(cmd: string): Promise<number>
{
    return new Promise((resolve, reject) =>
    {
        const cp = spawn(cmd, { shell: true, stdio: 'inherit' });
        cp.on('exit', (code) =>
        {
            if (code === 0) resolve(code);
            else reject(new Error(`Command failed with code ${code}`));
        });
        cp.on('error', reject);
    });
}

// ============================================================================
// Main
// ============================================================================

async function main(): Promise<void>
{
    // Parse CLI arguments
    const args = process.argv.slice(2);
    const options = parseArgs(args);

    // Auto-detect compiler.config.json if no config specified
    if (!options.configPath)
    {
        const defaultConfigPath = path.join(process.cwd(), 'compiler.config.json');
        if (await fs.access(defaultConfigPath).then(() => true).catch(() => false))
        {
            options.configPath = defaultConfigPath;
        }
    }

    // Get source code
    let source: string;

    if (options.source)
    {
        // Read from file
        source = await fs.readFile(options.source, 'utf-8');
    } else
    {
        // Use default demo source
        source = 'return 1 + 2 + 3;';
        console.log(`No input file provided, using demo: "${source}"`);
    }

    if (options.importTree)
    {
        if (!options.source)
        {
            console.error('The --import-tree option requires an input file path.');
            process.exit(1);
        }

        const report = await buildImportGraph(path.resolve(options.source));
        console.log(renderImportTree(report));
        process.exit(report.cycles.length > 0 ? 1 : 0);
    }

    // Run compilation pipeline
    await runPipeline(source, options);
}

main().catch(err =>
{
    if (err instanceof Error)
    {
        // an internal error wraps what failed: its message says where, the cause says what in the compiler
        if (err.cause instanceof Error)
            console.error('Fatal error:', `${err.message}\n\nCaused by: ${err.cause.stack ?? err.cause.message}`);
        else
            console.error('Fatal error:', err.stack ?? err.message);
    } else
    {
        console.error('Fatal error:', err);
    }
    process.exit(1);
});
