/**
 * Dynamic extension loader for loading compiler extensions from config or CLI.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import type { CompilerExtension, ExtensionMetadata, OptionPlugin } from './extensions.js';
import { PluginRegistry } from '../pipeline/plugin-registry.js';
import type { PhaseName, PhasePlugin, PhaseSupport, PipelineContext, PipelinePhaseConfig } from '../index.js';
import type { OperatorRegistry } from './operator-registry.js';
import type { CompilationOptions } from '../compiler/index.js';

export interface Extension<TType = string>
{
    metadata?: ExtensionMetadata;
    phases?: PipelinePhaseConfig<any>[];
    plugins: CompilerExtension<TType>[];
}

// ============================================================================
// Extension Loader Configuration
// ============================================================================

/**
 * Configuration for extension loading.
 */
export interface ExtensionConfig<TType = string>
{
    /** Paths to extension modules */
    extensions?: string[];
    /** Inline extension definitions */
    inlineExtensions?: Extension<TType>[];
    /** Search paths for extensions */
    searchPaths?: string[];
    /** Whether to load built-in extensions */
    loadBuiltins?: boolean;
    compiler?: Partial<CompilationOptions<TType>>;
}

/**
 * Result of loading an extension.
 */
export interface ExtensionLoadResult<TType = string>
{
    readonly success: boolean;
    readonly extension?: Extension<TType>;
    readonly error?: string;
    readonly path?: string;
}

// ============================================================================
// Extension Loader
// ============================================================================

/**
 * Loads compiler extensions dynamically from various sources.
 */
export class ExtensionLoader<TType>
{
    private readonly optionPlugins: OptionPlugin<TType>[] = [];

    getPlugins<TPhase extends PhaseName, TContext extends PipelineContext<TPhase>, TAnyInput, TAnyOutput, TOutput extends TAnyOutput, TPrevious, TRoot extends PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TOutput, TPrevious, TRoot>>(phase: TPhase): PluginRegistry<TPhase, TContext, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot>
    {
        const output = new PluginRegistry<TPhase, TContext, TAnyInput, TAnyOutput, TOutput, TPrevious, TRoot>(phase);

        output.registerPlugins(this.phasedRegistries[phase]?.plugins as any);
        output.registerPlugins(this.phasedRegistries['walk']?.plugins as any);

        return output;
    }

    initializeOptions(options: Omit<CompilationOptions<TType>, 'source'>)
    {
        Object.assign(this.options, options);

        this.optionPlugins.forEach(p => p.initializeOptions(options));
    }

    public readonly loadedExtensions = new Map<string, Extension<TType>>();
    private readonly searchPaths: string[] = [];

    public readonly options: Partial<CompilationOptions<TType>> = {};

    constructor(private readonly baseDir: string = process.cwd())
    {
        this.searchPaths = [
            path.join(baseDir, 'extensions'),
            path.join(baseDir, 'node_modules'),
            path.join(baseDir, 'plugins'),
        ];
    }

    /**
     * Add a search path for extensions.
     */
    addSearchPath(searchPath: string): void
    {
        this.searchPaths.push(path.resolve(this.baseDir, searchPath));
    }

    /**
     * Load extensions from a configuration file.
     */
    async loadFromConfig(configPath: string): Promise<ExtensionLoadResult<TType>[]>
    {
        const results: ExtensionLoadResult<TType>[] = [];

        try
        {
            const configContent = await fs.readFile(configPath, 'utf-8');
            const config: ExtensionConfig<TType> = JSON.parse(configContent);

            // Load inline extensions
            if (config.inlineExtensions)
            {
                for (const ext of config.inlineExtensions)
                {
                    this.registerExtension(ext);
                    results.push({
                        success: true,
                        extension: ext
                    });
                }
            }

            // Add custom search paths
            if (config.searchPaths)
            {
                for (const sp of config.searchPaths)
                {
                    this.addSearchPath(sp);
                }
            }

            // Load extensions from paths
            if (config.extensions)
            {
                for (const extPath of config.extensions)
                {
                    const result = await this.loadExtension(extPath);
                    results.push(result);
                }
            }

            if (config.compiler)
                Object.assign(this.options, config.compiler);

        } catch (error)
        {
            results.push({
                success: false,
                error: `Failed to load config from ${configPath}: ${error}`,
                path: configPath
            });
        }

        return results;
    }

    /**
     * Load extensions from CLI arguments.
     */
    async loadFromCLI(extensionPaths: string[]): Promise<ExtensionLoadResult<TType>[]>
    {
        const results: ExtensionLoadResult<TType>[] = [];

        for (const extPath of extensionPaths)
        {
            const result = await this.loadExtension(extPath);
            results.push(result);
        }

        return results;
    }

    /**
     * Load a single extension from a path.
     */
    async loadExtension(extensionPath: string): Promise<ExtensionLoadResult<TType>>
    {
        // Try to resolve the extension path
        const resolvedPath = await this.resolveExtensionPath(extensionPath);

        if (!resolvedPath)
        {
            return {
                success: false,
                error: `Extension not found: ${extensionPath}`,
                path: extensionPath
            };
        }

        try
        {
            // Dynamic import
            const module = await import(resolvedPath);

            // Look for default export or named exports
            let extension: Extension<TType> | undefined;

            if (module.default)
            {
                extension = this.instantiate(module.default);
            } else if (module.extension)
            {
                extension = this.instantiate(module.extension);
            } else
            {
                // Try to find any exported extension
                for (const key of Object.keys(module))
                {
                    const value = module[key];
                    if (this.isExtensionImportable(value))
                    {
                        extension = this.instantiate(value);
                        break;
                    }
                }
            }

            if (!extension)
            {
                return {
                    success: false,
                    error: `No valid extension found in module: ${extensionPath}`,
                    path: resolvedPath
                };
            }

            this.registerExtension(extension);

            return {
                success: true,
                extension,
                path: resolvedPath
            };

        } catch (error)
        {
            return {
                success: false,
                error: `Failed to load extension: ${error}`,
                path: resolvedPath
            };
        }
    }
    instantiate(value: any): Extension<TType> | undefined
    {
        if (this.isExtension(value))
            return value;

        if (typeof value === 'function')
        {
            return new value();
        }
    }

    /**
     * Register an extension directly.
     */
    registerExtension(extension: Extension<TType>): void
    {
        const metadata = extension.metadata;
        if (!metadata)
            throw new Error('Extension has no metadata');
        if (this.loadedExtensions.has(metadata.name))
        {
            return;
        }
        this.loadedExtensions.set(metadata.name, extension);

        // If extension has a plugins method, get and register the plugins
        const plugins = extension.plugins ?? [];
        for (const plugin of plugins)
            this.registerPlugin(plugin);
    }

    public readonly phasedRegistries: { [key in PhaseName]?: PluginRegistry<key> } = {};

    /** Semantic analyzers */
    // public readonly emitPlugins: PluginRegistry<'emit', EmitPlugin<unknown, ExpressionLite | Statement, TType>> = new PluginRegistry();
    // public readonly semanticAnalyzers: PluginRegistry<SemanticAnalyzer<TType, ISemanticContext<TType>, any>> = new PluginRegistry();
    // public readonly astWalkers: AstPluginRegistry<WalkerPlugin<TType, unknown>, TType, ISemanticContext<TType>, void> = new AstPluginRegistry();

    // /** Code generators */
    // public readonly codeGenerators: PluginRegistry<CodeGenerator<TType, CodeGenContext, unknown>> = new PluginRegistry();


    /**
     * Register a single plugin based on its type.
     */
    public registerPlugin(plugin: CompilerExtension<TType>): void
    {
        const canPhases: string[] = [];
        let obj: object = plugin;
        while (obj)
        {
            canPhases.push(...Object.getOwnPropertyNames(obj).filter(x => x.startsWith('can_')));
            obj = Object.getPrototypeOf(obj);
        }
        // const canPhases = Object.getOwnPropertyNames(plugin).filter(x => x.startsWith('can_')).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(plugin)).filter(x => x.startsWith('can_')));

        if ('initializeOptions' in plugin)
            this.optionPlugins.push(plugin);

        for (const canPhase of canPhases)
        {
            const phase = canPhase.substring(4) as PhaseName;
            if (ExtensionLoader.isPhasePlugin(phase, plugin) || ExtensionLoader.isPhasePlugin('walk', plugin))
            {
                this.phasedRegistries[phase] = this.phasedRegistries[phase] as any ?? new PluginRegistry<PhaseName>(phase);
                this.phasedRegistries[phase]!.registerPlugin(plugin as any);
            }
        }

    }

    public static isPhasePlugin<TPhase extends PhaseName>(phase: TPhase, ext: any): ext is PhasePlugin<TPhase>
    {
        return ext && typeof ext == 'object' && typeof ext[`can_${phase}`] === 'function'
            && typeof ext[phase] === 'function';
    }

    // public static isParserPlugin<TType>(ext: any): ext is ParserPlugin<Expression | Statement, TType>
    // {
    //     return typeof ext.can_parse === 'function'
    //         && typeof ext.parse === 'function';
    // }

    // public static isEmitPlugin<TType>(ext: any): ext is EmitPlugin<unknown, Expression | Statement>
    // {
    //     return typeof ext?.can_emit === 'function'
    //         && typeof ext?.emit === 'function';
    // }

    // public static isAstWalker<TType>(ext: any): ext is NoPhaseSupport<TType>
    // {
    //     return typeof ext?.can_walk === 'function'
    //         && typeof ext?.walk === 'function';
    // }

    // public static isCodeGenerator<TType, TOutput>(ext: any): ext is CodeGenerator<TType, CodeGenContext, TOutput>
    // {
    //     return typeof ext?.createContext === 'function'
    //         && Array.isArray(ext?.supportedTargets);
    // }

    /**
     * Get all loaded extensions.
     */
    /** the declaration of a phase by the loaded extensions (the first one that declares requirements wins) */
    phaseConfig(name: PhaseName): PipelinePhaseConfig<any> | undefined
    {
        let found: PipelinePhaseConfig<any> | undefined;
        for (const extension of this.loadedExtensions.values())
            for (const phase of extension.phases ?? [])
                if (phase.name === name)
                {
                    found ??= phase;
                    if (phase.imports)
                        return phase;
                }
        return found;
    }

    getExtensions(): Extension<TType>[]
    {
        return Array.from(this.loadedExtensions.values());
    }

    // /**
    //  * Get extensions by type.
    //  */
    // getParserPlugins(): ParserPlugin<Expression | Statement, TType>[]
    // {
    //     return this.getExtensions().flatMap(ext => ext.plugins).filter(ExtensionLoader.isParserPlugin<TType>);
    // }

    // getSemanticAnalyzers(): SemanticAnalyzer<TType>[]
    // {
    //     return this.getExtensions().flatMap(ext => ext.plugins).filter(ExtensionLoader.isSemanticAnalyzer<TType>);
    // }

    // getCodeGenerators(): CodeGenerator<TType, CodeGenContext, unknown>[]
    // {
    //     return this.getExtensions().flatMap(ext => ext.plugins).filter(ExtensionLoader.isCodeGenerator<TType, unknown>);
    // }

    /**
     * Resolve an extension path.
     */
    private async resolveExtensionPath(extensionPath: string): Promise<string | null>
    {
        // Check if it's an absolute path
        if (path.isAbsolute(extensionPath))
        {
            if (await this.fileExists(extensionPath))
            {
                return extensionPath;
            }
            return null;
        }

        // Try to import as a package export directly (e.g., "compiler/full")
        if (extensionPath.includes('/') && !extensionPath.startsWith('.'))
        {
            try
            {
                // If it's a package export, just return it as-is
                // and let the import statement handle it
                return extensionPath;
            } catch
            {
                // Fall through to other resolution methods
            }
        }

        // Check if it's a relative path from base dir
        const relativePath = path.resolve(this.baseDir, extensionPath);
        if (await this.fileExists(relativePath))
        {
            return relativePath;
        }

        // Search in search paths
        for (const searchPath of this.searchPaths)
        {
            const fullPath = path.join(searchPath, extensionPath);
            if (await this.fileExists(fullPath))
            {
                return fullPath;
            }

            // Try with .js extension
            if (await this.fileExists(fullPath + '.js'))
            {
                return fullPath + '.js';
            }

            // Try as a package (index.js)
            const indexPath = path.join(fullPath, 'index.js');
            if (await this.fileExists(indexPath))
            {
                return indexPath;
            }
        }

        return null;
    }

    private async fileExists(filePath: string): Promise<boolean>
    {
        try
        {
            await fs.access(filePath);
            return true;
        } catch
        {
            return false;
        }
    }

    private isExtension(value: any): value is Extension<TType>
    {
        return value && Array.isArray(value.plugins) || typeof value == 'function';
    }

    private isExtensionImportable(value: any): boolean
    {
        return this.isExtension(value) || typeof value == 'function';
    }

}