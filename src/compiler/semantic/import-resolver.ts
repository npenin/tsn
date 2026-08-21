/**
 * Import Resolver - Semantic analyzer for multi-file compilation
 * 
 * Discovers import declarations and tracks dependencies.
 * The actual file loading and compilation is done in the compiler's compile method.
 */

import path from 'node:path';
import fs, { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FunctionDeclaration, Program } from '../../parser/statements/index.js';
import type { ImportDeclaration, ImportSpecifier } from '../plugins/statements/import-declaration.js';
import { isStandardLibrary, StandardLibraries } from '../llvm/plugins/stdlib-handler.js';
import { augmentResults, DefaultPipelineContext, PhaseHolder, type PhaseName, type PipelineContext, type PipelineRunResult } from '../../pipeline/index.js';
import type { Located, LocatedASTNode } from '../../shared/extensions.js';
import { Compiler } from '../compiler.js';
import type { ExtensionLoader } from '../../shared/extension-loader.js';
import type { CompilationOptions } from '../types.js';
import { llvmToType, type LLVMIRType } from '../../llvm-adapter/llvm-ir-ast.js';
import type { FunctionType, Type } from './plugins/type-inference/_types.js';
import type { TypeInferenceContext } from './index.js';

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
}

export function resolveImportPath(importPath: string, baseDir: string): string
{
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

        const tryExtensions = ['.ts', '.js', '.lang'];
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

export interface CompiledModuleInfo<TType>
{
    program: Program;
    exports: Record<string, TType>;
    ir?: unknown;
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
    extends PhaseHolder<Type<LLVMIRType>, 'resolveImport', ImportResolverContext<Type<LLVMIRType>>, LocatedASTNode, Located & Program, LocatedASTNode>
// implements SemanticAnalyzer<TType, ImportResolverContext>
{
    public readonly phaseRoot = 'resolveImport';

    constructor()
    {
        super('resolveImport');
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

        // Find all import declarations
        for (const statement of node.statements)
        {
            if (statement.statementKind === 'import-declaration')
            {
                const importDecl = statement as Located & (ImportDeclaration);
                const resolvedPath = this.resolveImportPath(importDecl.from, context.baseDir);
                // if (isStandardLibrary(resolvedPath))
                // {
                context.discoveredImports.push({
                    importPath: importDecl.from,
                    resolvedPath,
                    imports: importDecl.imports
                });
                // }
                // else
                //     context.discoveredImports.push({
                //         importPath: importDecl.from,
                //         resolvedPath,
                //         imports: importDecl.imports 
                //     });

                // context.reportWarning(`Discovered import: ${importDecl.from} -> ${resolvedPath}`, importDecl.loc);
            }
        }


        context.discoveredImports?.forEach(i =>
        {
            if (i.resolvedPath === 'std:libc')
            {
                ImportResolverAnalyzer.importModule(i.resolvedPath, context.options);
            }
        });

        return context.pass(node);
    }

    public static importModule<TNative>(absolutePath: string, options: CompilationOptions<TNative>): PipelineRunResult<CompiledModuleInfo<Type<TNative>>> 
    {
        const compiledModules = options.compiledModules!;

        const cached = compiledModules!.get(absolutePath);
        if (cached)
            return cached;


        if (absolutePath in StandardLibraries)
        {
            compiledModules.set(absolutePath, {
                success: true,
                diagnostics: [],
                executedPhases: {},
                output: {
                    program: {
                        statementKind: 'program',
                        statements: Object.entries(StandardLibraries[absolutePath as keyof typeof StandardLibraries]).map(e =>
                        {
                            return {
                                statementKind: 'function-declaration',
                                exported: true,
                                name: e[0],
                                generic: undefined,
                                parameters: e[1].params,
                                body: { statementKind: 'block', statements: [], loc: { start: { offset: 0, line: 0, column: 0 }, end: { offset: 0, line: 0, column: 0 } } },
                                returnType: llvmToType(e[1].returnType),
                                loc: { start: { offset: 0, line: 0, column: 0 }, end: { offset: 0, line: 0, column: 0 } }
                            } as Located & FunctionDeclaration<Type<LLVMIRType>>;
                        })
                    },
                    exports: Object.fromEntries(Object.entries(StandardLibraries['std:libc']).map(e =>
                    {
                        return [e[0], {
                            kind: 'function',
                            params: e[1].params.map(p => ({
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
        const compiler = new Compiler<TNative, Located & Program>({
            ...options,
            phases: options.phases,
            source: absolutePath,
            loader: options.loader,
            compiledModules,
        });
        const mdule = {
            success: false,
            diagnostics: [],
            executedPhases: {},
        } as PipelineRunResult<CompiledModuleInfo<Type<TNative>>>;
        compiledModules.set(absolutePath, mdule);
        const program = compiler.compile(readFileSync(absolutePath, { encoding: 'utf-8' }), absolutePath, true);
        augmentResults(mdule, program);
        const inferredModuleContext = program.executedPhases?.inferType as TypeInferenceContext<TNative> | undefined;
        if (!program.success)
            mdule.output = {
                program: program.output!, exports: Object.fromEntries(
                    Array.from(inferredModuleContext?.currentScope?.variables?.entries() ?? []).map(([name, variable]) => [name, variable.type])
                )
            };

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