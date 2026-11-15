import { declareExport, setImportedDeclarationLoader } from '../type-inference/_declare.js';
/**
 * Import Resolver - Semantic analyzer for multi-file compilation
 * 
 * Discovers import declarations and tracks dependencies.
 * The actual file loading and compilation is done in the compiler's compile method.
 */

import path from 'node:path';
import fs, { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ClassDeclaration, FunctionDeclaration, Program } from '../../../../parser/statements/index.js';
import type { ImportDeclaration, ImportSpecifier } from '../../../plugins/statements/import-declaration.js';
import { injectHostGlobalImports } from './global-imports.js';
import { isStandardLibrary, StandardLibraries } from '../../../llvm/plugins/stdlib-handler.js';
import { augmentResults, DefaultPipelineContext, PhaseHolder, PipelineRunner, type PhaseName, type PipelineContext, type PipelineRunResult, type PhaseSupport } from '../../../../pipeline/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { ExtensionLoader } from '../../../../shared/extension-loader.js';
import type { CompilationOptions } from '../../../types.js';
import { llvmToType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { FunctionType, Type } from '../type-inference/_types.js';
import type { TypeInferenceContext } from '../../index.js';
import { StringCursor } from '../../../../parser/parser.js';
import type { SourcePosition } from '../../../../parser/types.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { BinaryExpression } from '../../../../parser/expressions/index.js';
import type { ExportDeclaration } from '../../../plugins/statements/export-declaration.js';
import type { EnumDeclaration } from '../../../plugins/statements/enum-declaration.js';
import type { TypeAliasDeclaration } from '../../../plugins/ecmascript/type-alias-declaration.js';

/**
 * Info about a discovered import
 */
export interface ImportInfo
{
    /** Original import path from source */
    importPath: string;

    /** Resolved file path */
    resolvedPath: string;

    /** Imported symbols and their aliases */
    imports: ImportSpecifier[];

    position: SourcePosition;
}

interface ImportReference
{
    importPath: string;
    imports: ImportSpecifier[];
}

function getImportReference(node: Record<string, any>): ImportReference | undefined
{
    if (node.statementKind === 'import-declaration' && typeof node.from === 'string')
        return { importPath: node.from, imports: node.imports ?? [] };

    if (node.kind === 'typeRef' && typeof node.modulePath === 'string' && typeof node.name === 'string')
        return { importPath: node.modulePath, imports: [{ name: node.name, alias: undefined, typeOnly: true }] };

    const moduleSpecifier = node.arguments?.[0];
    if (node.type === ExpressionType.CallExpression
        && node.method?.type === ExpressionType.ConstantExpression
        && node.method.value === 'import'
        && moduleSpecifier?.type === ExpressionType.ConstantExpression
        && typeof moduleSpecifier.value === 'string')
    {
        return { importPath: moduleSpecifier.value, imports: [] };
    }
}

function getImportReferences(node: Record<string, any>): ImportReference[]
{
    const references = [getImportReference(node)].filter((reference): reference is ImportReference => !!reference);
    const types = [node.returnType, node.declaredType, node.type, ...(node.parameters ?? []).map((parameter: any) => parameter.type)];
    if (node.type === 'function-declaration' || node.statementKind === 'class-method'
        || node.statementKind === 'variable-declaration' || node.statementKind === 'type-alias-declaration'
        || node.statementKind === 'class-property' || node.statementKind === 'class-accessor')
    {
        for (const type of types)
        {
            const reference = type && typeof type === 'object' ? getImportReference(type) : undefined;
            if (reference)
                references.push(reference);
        }
    }
    return references;
}

function recordImport(context: ImportResolverContext<any>, importPath: string, imports: ImportSpecifier[], position?: SourcePosition): void
{
    const resolvedPath = resolveImportPath(importPath, context.baseDir ?? process.cwd());
    const importInfo: ImportInfo = {
        importPath,
        resolvedPath,
        imports,
        position: position ?? { line: 0, column: 0, offset: 0 }
    };
    context.discoveredImports ??= [];
    context.discoveredImports.push(importInfo);
    context.options.compiledModules!.get(context.options.source!)!.output!.imports[importPath] = importInfo;
}

function mergeReExports(currentExports: Record<PropertyKey, Type<any>>, importedExports: Record<PropertyKey, Type<any>> | undefined, imports: ImportSpecifier[]): void
{
    if (!importedExports)
        return;

    for (const specifier of imports)
    {
        if (specifier.name === '*')
        {
            for (const [name, value] of Object.entries(importedExports))
            {
                if (name === 'default')
                    continue;
                currentExports[name] = value as Type<any>;
            }
            continue;
        }

        const exportName = specifier.alias ?? specifier.name;
        if (specifier.name in importedExports)
            currentExports[exportName] = importedExports[specifier.name] as Type<any>;
    }
}

export class ImportResolverWalkPlugin implements PhaseSupport<'resolveImport', ImportResolverContext<any>, LocatedASTNode, LocatedASTNode, LocatedASTNode, LocatedASTNode>
{
    can_resolveImport(node: LocatedASTNode): node is LocatedASTNode
    {
        const candidate = node as Record<string, any>;
        return getImportReferences(candidate).length > 0 || candidate.kind === 'typeRef';
    }

    resolveImport(node: LocatedASTNode, context: ImportResolverContext<any>, composer: any): PipelineRunResult<LocatedASTNode>
    {
        const candidate = node as Record<string, any>;
        for (const reference of getImportReferences(candidate))
            recordImport(context, reference.importPath, reference.imports, candidate.loc?.start);

        if (candidate.type === ExpressionType.CallExpression)
        {
            for (const argument of candidate.arguments ?? [])
                augmentResults(context, composer.walk(argument, context, composer));
        }
        else if (candidate.kind === 'typeRef')
        {
            for (const child of [candidate.base, ...(candidate.typeArgs ?? []), ...(candidate.typeParams ?? [])])
                if (child && typeof child === 'object' && child.kind === 'typeRef')
                    augmentResults(context, composer.walk(child, context, composer));
        }
        else if (candidate.type === 'function-declaration' || candidate.statementKind === 'class-method')
        {
            if (candidate.body)
                augmentResults(context, composer.walk(candidate.body, context, composer));
        }
        else if (candidate.statementKind === 'variable-declaration' && candidate.initializer)
        {
            augmentResults(context, composer.walk(candidate.initializer, context, composer));
        }
        else if ((candidate.statementKind === 'class-property' || candidate.statementKind === 'class-accessor') && candidate.initializer)
        {
            augmentResults(context, composer.walk(candidate.initializer, context, composer));
        }

        return context;
    }
}

/** host modules implemented in the language itself (shims): the import resolves to a source file */
const shimModules: Record<string, string> = {
    'node:path': '../../../../../src/compiler/plugins/ecmascript-base/node-path.tsn',
    'node:fs': '../../../../../src/compiler/plugins/ecmascript-base/node-fs.tsn',
    'node:process': '../../../../../src/compiler/plugins/ecmascript-base/node-process.tsn',
    'fs': '../../../../../src/compiler/plugins/ecmascript-base/node-fs.tsn',
};

export function resolveImportPath(importPath: string, baseDir: string): string
{
    const shim = shimModules[importPath];
    if (shim)
        return fileURLToPath(import.meta.resolve(shim));

    if (isStandardLibrary(importPath))
    {
        return importPath;
    }

    if (importPath.startsWith('file://'))
    {
        try
        {
            return fileURLToPath(importPath);
        } catch
        {
            return importPath;
        }
    }

    if (importPath.startsWith('./') || importPath.startsWith('../'))
    {
        let resolvedPath = path.resolve(baseDir, importPath);

        if (resolvedPath.endsWith('.js'))
            resolvedPath = resolvedPath.slice(0, -3);

        const tryExtensions = ['.tsn', '.ts', '.js', '.lang'];
        for (const ext of tryExtensions)
        {
            const pathWithExt = resolvedPath + ext;
            try
            {
                fs.accessSync(pathWithExt);
                return pathWithExt;
            } catch
            {
                // Continue to next extension
            }
        }

        return resolvedPath + '.ts';
    }

    if (importPath.startsWith('/'))
    {
        return importPath;
    }

    return path.resolve(baseDir, importPath);
}

export interface CompiledModuleInfo<TNative>
{
    program: Program;
    exports: Record<PropertyKey, Type<TNative>>;
    imports: Record<string, ImportInfo>;
    ir?: unknown;
    lastPhase?: PhaseName | undefined;
}

export function registerCompiledModule<TType>(
    compiledModules: Map<string, CompiledModuleInfo<TType>> | undefined,
    resolvedPath: string,
    moduleInfo: CompiledModuleInfo<TType>
): void
{
    if (!compiledModules)
        return;

    compiledModules.set(resolvedPath, moduleInfo);
}

/**
 * Context extension for import resolution
 */
export interface ImportResolverContext<TNative> extends PipelineContext<'resolveImport'>
{
    /** Discovered imports to be resolved */
    discoveredImports?: ImportInfo[];

    /** The directory of the current file being compiled */
    baseDir?: string;

    loader: ExtensionLoader<TNative>;

    options: CompilationOptions<TNative>
}

/**
 * Import Resolver semantic analyzer.
 * 
 * Discovers import declarations and registers them for processing.
 * The actual file loading and compilation happens during the compilation phase.
 */
export class ImportResolverAnalyzer
    extends PhaseHolder<LLVMIRType, 'resolveImport', ImportResolverContext<LLVMIRType>, LocatedASTNode, Located & Program, LocatedASTNode>
// implements SemanticAnalyzer<TType, ImportResolverContext>
{
    public readonly phaseRoot = 'resolveImport';

    constructor()
    {
        super('resolveImport');
    }

    firstTimeInitialize(loader: ExtensionLoader<LLVMIRType>): void
    {
        super.firstTimeInitialize(loader);
        this.pluginOverrideRegistry.registerPlugin({
            can_resolveImport(node): node is BinaryExpression
            {
                return node && 'type' in node && node.type === 'binary' && (node as BinaryExpression<any>).operator === 'as';
            },
            resolveImport(node: BinaryExpression, context, composer)
            {
                return composer.resolveImport(node.left, context, composer);
            }
        });
        this.pluginOverrideRegistry.registerPlugin({
            can_resolveImport(node): node is ExportDeclaration
            {
                return node && 'statementKind' in node && node.statementKind === 'export-declaration' && 'declaration' in node && typeof node.declaration === 'object' && node.declaration !== null;
            },
            resolveImport(node: ExportDeclaration, context, composer)
            {
                const declaration = node.declaration;
                if (!declaration)
                    return context;

                if ('statementKind' in declaration)
                {
                    switch (declaration.statementKind)
                    {
                        case 'import-declaration':
                            recordImport(context, (declaration as ImportDeclaration).from, (declaration as ImportDeclaration).imports, node.loc?.start);
                            {
                                const importedFrom = (declaration as ImportDeclaration).from;
                                const currentModule = context.options.compiledModules!.get(context.options.source!)!;
                                const importedModule = ImportResolverAnalyzer.importModule(resolveImportPath(importedFrom, context.baseDir ?? path.dirname(context.options.source ?? process.cwd())), context.options);
                                if (importedModule.success)
                                    mergeReExports(currentModule.output!.exports, importedModule.output?.exports, (declaration as ImportDeclaration).imports);
                            }
                            break;
                        case 'enum-declaration':
                            context.options.compiledModules!.get(context.options.source!)!.output!.exports[(declaration as EnumDeclaration).name] = {
                                kind: 'enum',
                                name: (declaration as EnumDeclaration).name,
                                members: new Map((declaration as EnumDeclaration).members.map(member => [member.name, member.value ?? 0]))
                            };
                            break;
                        case 'class-declaration':
                            {
                                // the signature-only declaration (members from annotations); the full inference replaces it
                                const currentExports = context.options.compiledModules!.get(context.options.source!)!.output!;
                                const declared = declareExport(currentExports.program, (declaration as ClassDeclaration<LLVMIRType>).name);
                                if (declared)
                                    currentExports.exports[(declaration as ClassDeclaration<LLVMIRType>).name] = declared;
                            }
                            break;
                        case 'function-declaration':
                        case 'type-alias-declaration':
                            // context.options.compiledModules!.get(context.options.source!)!.output!.exports[(declaration as FunctionDeclaration<LLVMIRType> | ClassDeclaration<LLVMIRType> | EnumDeclaration | TypeAliasDeclaration<LLVMIRType>).name] = {
                            //     kind: declaration.statementKind,
                            //     name: (declaration as FunctionDeclaration<LLVMIRType> | ClassDeclaration<LLVMIRType> | EnumDeclaration | TypeAliasDeclaration<LLVMIRType>).name
                            // };
                            break;
                    }
                }
                else

                    switch (declaration.type)
                    {
                        case 'function-declaration':
                            context.options.compiledModules!.get(context.options.source!)!.output!.exports[(declaration as FunctionDeclaration<LLVMIRType> | ClassDeclaration<LLVMIRType>).name] = {
                                kind: 'function',
                                parameters: (declaration as FunctionDeclaration<LLVMIRType>).parameters.map(p => ({
                                    ...p,
                                    type: p.declaredType!
                                })),
                                returnType: (declaration as FunctionDeclaration<LLVMIRType>).returnType!
                            }
                            break;
                    }

                return context;
            }
        });
        this.pluginOverrideRegistry.registerPlugin(new ImportResolverWalkPlugin());
    }

    createContext(context: PipelineContext<any>, loader: ExtensionLoader<Type<LLVMIRType>>, options: CompilationOptions<Type<LLVMIRType>>): ImportResolverContext<Type<LLVMIRType>>
    {
        return Object.assign(new DefaultPipelineContext(context.currentPhase, context.executedPhases), { loader, options });
    }

    can_resolveImport(node: LocatedASTNode): node is Located & Program
    {
        return 'statementKind' in node && node.statementKind == 'program';
    }

    resolveImport(node: Located & (Program), context: ImportResolverContext<LLVMIRType>): PipelineRunResult<LocatedASTNode>
    {
        if (!this.can_resolveImport(node))
        {
            return context;
        }

        // Initialize context if needed
        context.discoveredImports ??= [];
        if (!context.baseDir)
        {
            context.baseDir = context.options.source ? path.dirname(context.options.source) : process.cwd();
        }

        injectHostGlobalImports(node, context.options.source, fileURLToPath(import.meta.resolve('../../../../../src/compiler/plugins/ecmascript-base/')), !!context.options.compiledModules?.get(context.options.source!)?.output);
        for (const statement of node.statements)
        {
            augmentResults(context, this.walk(statement, context, this));
        }

        const parseOptions = {
            ...context.options,
            isScript: false,
            phases: context.options.phases.slice(0, context.options.phases.indexOf(context.currentPhase) + 1),
        };

        context.discoveredImports?.forEach(i =>
        {
            // if (i.resolvedPath === 'std:libc')
            // {
            const mdule = ImportResolverAnalyzer.importModule(i.resolvedPath, parseOptions);
            if (!mdule.success && mdule.diagnostics.length === 1 && mdule.diagnostics[0]!.code === i.resolvedPath)
            {
                context.reportRecoverableError(`No module found for import: ${i.importPath}`, i.position);
            }
            augmentResults(context, mdule);
            // }
        });

        if (!context.success)
            return context;

        const postResolveImportOptions = {
            ...context.options,
            isScript: false,
            phases: context.options.phases.slice(context.options.phases.indexOf(context.currentPhase) + 1),
            allPhases: context.options.allPhases ?? context.options.phases,
        };

        const order = ImportResolverAnalyzer.topoOrder(new Map(context.discoveredImports.map(di => [di.resolvedPath, context.options.compiledModules!.get(di.resolvedPath)!.output!])));

        // modules this one imports only for their types are parsed and declared, never compiled for it
        const runtimePaths = new Set(context.discoveredImports.filter(info => ImportResolverAnalyzer.hasRuntimeImport(info as ImportInfo)).map(info => info.resolvedPath));
        for (const mdule of order)
            if (runtimePaths.has(mdule))
                augmentResults(context, ImportResolverAnalyzer.importModule(mdule, postResolveImportOptions));
        // }

        return context.pass(node);
    }

    private static topoOrder(modules: Map<string, CompiledModuleInfo<any>>): string[]
    {
        const inDegree = new Map<string, number>([...modules.keys()].map(p => [p, 0]));
        const dependents = new Map<string, string[]>();

        for (const [p, rec] of modules)
        {
            for (const imp of Object.values(rec.imports))
            {
                if (!ImportResolverAnalyzer.hasRuntimeImport(imp))
                    continue;

                if (!modules.has(imp.resolvedPath)) continue; // stdlib etc.
                inDegree.set(p, inDegree.get(p)! + 1);
                dependents.set(imp.resolvedPath, [...(dependents.get(imp.resolvedPath) ?? []), p]);
            }
        }

        const queue = [...inDegree].filter(([, d]) => d === 0).map(([p]) => p);
        const order: string[] = [];

        while (queue.length)
        {
            const p = queue.shift()!;
            order.push(p);
            for (const dep of dependents.get(p) ?? [])
            {
                inDegree.set(dep, inDegree.get(dep)! - 1);
                if (inDegree.get(dep) === 0) queue.push(dep);
            }
        }

        if (order.length !== modules.size)
        {
            const stuck = [...inDegree].filter(([, d]) => d > 0).map(([p]) => p);
            throw new Error(`Circular import involving: ${stuck.join(', ')}`);
        }

        return order; // D, C, B, A for your example
    }

    private static hasRuntimeImport(importInfo: ImportInfo): boolean
    {
        return importInfo.imports.length === 0 || importInfo.imports.some(specifier => !specifier.typeOnly);
    }

    /** Modules whose pipeline is currently running (guards against re-entrant resumes on import cycles). */
    private static readonly inProgress = new Set<string>();

    /**
     * Runs the phases of `options.phases` that a cached module has not executed yet,
     * starting from its parsed program. This is what makes the two-stage import
     * scheme work: imports are first run up to `resolveImport`, then the
     * remaining phases are run in dependency order.
     */
    private static resumeModule<TNative>(absolutePath: string, cached: PipelineRunResult<CompiledModuleInfo<TNative>>, phases: PhaseName[], options: CompilationOptions<TNative>): PipelineRunResult<CompiledModuleInfo<TNative>>
    {
        const context = new DefaultPipelineContext(phases[0]!, { ...cached.executedPhases });
        ImportResolverAnalyzer.inProgress.add(absolutePath);
        try
        {
            // Transitive imports were only run up to `resolveImport` (when this
            // module resolved its own imports); bring them to the same phases
            // first, so their exports are typed before this module uses them.
            for (const importInfo of Object.values(cached.output!.imports))
            {
                if (importInfo.resolvedPath === absolutePath || !options.compiledModules!.has(importInfo.resolvedPath))
                    continue;
                augmentResults(cached, ImportResolverAnalyzer.importModule(importInfo.resolvedPath, options));
            }
            if (!cached.success)
                return cached;

            const result = new PipelineRunner({
                ...options,
                isScript: false,
                phases,
                source: absolutePath,
                loader: options.loader,
                compiledModules: options.compiledModules!,
            }).run(cached.output!.program, context as any, true);

            augmentResults(cached, result);
            cached.executedPhases = context.executedPhases;
            if (result.success)
            {
                const generatedOutput = result.output;
                if (generatedOutput && typeof generatedOutput === 'object' && 'kind' in generatedOutput && generatedOutput.kind === 'module')
                    cached.output!.ir = generatedOutput;
                cached.output!.lastPhase = context.currentPhase;
            }
            return cached;
        }
        finally
        {
            ImportResolverAnalyzer.inProgress.delete(absolutePath);
        }
    }

    public static importModule<TNative>(absolutePath: string, options: CompilationOptions<TNative>): PipelineRunResult<CompiledModuleInfo<TNative>>
    {
        const compiledModules = options.compiledModules!;

        const cached = compiledModules!.get(absolutePath);
        if (cached)
        {
            if (absolutePath in StandardLibraries
                || ImportResolverAnalyzer.inProgress.has(absolutePath)
                || !cached.success
                || !cached.output?.program)
                return cached;

            const executed = cached.executedPhases ?? {};
            const remaining = options.phases.filter(phase => phase !== 'parse' && !(phase in executed));
            if (!remaining.length)
                return cached;

            return ImportResolverAnalyzer.resumeModule(absolutePath, cached, remaining, options);
        }


        if (absolutePath in StandardLibraries)
        {
            compiledModules.set(absolutePath, {
                success: true,
                canContinue: true,
                diagnostics: [],
                executedPhases: {},
                output: {
                    imports: {},
                    lastPhase: options.phases[options.phases.length - 1]!,
                    program: {
                        statementKind: 'program',
                        statements: Object.entries(StandardLibraries[absolutePath as keyof typeof StandardLibraries]).map(e =>
                        {
                            return {
                                statementKind: 'export-declaration',
                                declaration: {
                                    type: 'function-declaration',
                                    exported: true,
                                    name: e[0],
                                    generic: undefined,
                                    isAsync: e[1].isAsync,
                                    parameters: e[1].parameters,
                                    body: { statementKind: 'block', statements: [], loc: { start: { offset: 0, line: 0, column: 0 }, end: { offset: 0, line: 0, column: 0 } } },
                                    returnType: llvmToType(e[1].returnType),
                                    loc: { start: { offset: 0, line: 0, column: 0 }, end: { offset: 0, line: 0, column: 0 } }
                                } as Located & FunctionDeclaration<Type<LLVMIRType>>
                            }
                        })
                    },
                    exports: Object.fromEntries(Object.entries(StandardLibraries['std:libc']).map(e =>
                    {
                        return [e[0], {
                            kind: 'function',
                            parameters: e[1].parameters.map(p => ({
                                ...p,
                                type: {
                                    kind: 'native',
                                    native: p.type
                                }
                            })),
                            returnType: { kind: 'native', native: e[1].returnType }
                        } as FunctionType<TNative>] as const;
                    }))
                }
            });
            return compiledModules!.get(absolutePath)!;
        }

        const mdule: PipelineRunResult<CompiledModuleInfo<TNative>> = {
            success: true,
            canContinue: true,
            diagnostics: [],
            executedPhases: {},
            output: {
                program: { statementKind: 'program', statements: [] },
                imports: {},
                exports: {},
                lastPhase: options.phases[0]
            }
        };
        compiledModules.set(absolutePath, mdule);

        const context = new DefaultPipelineContext(options.phases[0] ?? 'parse', {});
        options.compiledModules!.set(absolutePath, context);

        let program: PipelineRunResult<Program>;
        ImportResolverAnalyzer.inProgress.add(absolutePath);
        try
        {
            program = new PipelineRunner({
                ...options,
                isScript: false,
                phases: options.phases,
                source: absolutePath,
                loader: options.loader,
                compiledModules,
            }).run<Program>(new StringCursor(readFileSync(absolutePath, { encoding: 'utf-8' }), absolutePath), context as any)
        }
        catch (e)
        {
            if (e && typeof e === 'object' && 'code' in e && e.code === 'ENOENT')
                return context.reportRecoverableErrorWithCode(absolutePath, 'No such module could be found named ' + absolutePath);
            throw e;
        }
        finally
        {
            ImportResolverAnalyzer.inProgress.delete(absolutePath);
        }
        // const program = compiler.compile(, absolutePath, true);
        augmentResults(mdule, program);
        mdule.executedPhases = context.executedPhases;
        // const inferredModuleContext = program.executedPhases?.inferType as TypeInferenceContext<TNative> | undefined;
        if (program.success)
        {
            const generatedOutput = program.output;
            const parsedProgram: unknown = compiledModules.get(absolutePath)?.output?.program;
            if (!parsedProgram || typeof parsedProgram !== 'object' || !('statementKind' in parsedProgram) || parsedProgram.statementKind !== 'program')
                return context.reportUnrecoverableError('Compilation completed without a parsed program');

            const generatedIR = generatedOutput
                && typeof generatedOutput === 'object'
                && 'kind' in generatedOutput
                && generatedOutput.kind === 'module'
                ? generatedOutput
                : undefined;
            // While the pipeline ran, the map held the run's context, and the
            // parser/import resolver recorded exports and imports on it.
            const moduleExports = compiledModules.get(absolutePath)?.output?.exports ?? mdule.output!.exports;
            const moduleImports = compiledModules.get(absolutePath)?.output?.imports ?? mdule.output!.imports;
            mdule.output = {
                ...mdule.output!,
                program: parsedProgram as Program,
                exports: moduleExports,
                imports: moduleImports,
                ir: generatedIR,
                lastPhase: context.currentPhase
                // exports: Object.fromEntries(
                //     Array.from(inferredModuleContext?.currentScope?.variables?.entries() ?? []).map(([name, variable]) => [name, variable.type])
                // )
            };
        }

        compiledModules.set(absolutePath, mdule);
        return mdule;
    }

    /**
     * Resolve an import path relative to the base directory
     */
    private resolveImportPath(importPath: string, baseDir: string): string
    {
        return resolveImportPath(importPath, baseDir);
    }
}
// the declaration pass (a lazily built `exports`) resolves what a module imports through this: the importer's own import statements may never have
// been resolved (a module reached only through type-only imports is parsed, not resolved)
setImportedDeclarationLoader((options, importerSource, from, exportedName) =>
{
    const loaded = ImportResolverAnalyzer.importModule(resolveImportPath(from, path.dirname(importerSource)), options as CompilationOptions<any>);
    return loaded.success ? loaded.output?.exports[exportedName] : undefined;
});
