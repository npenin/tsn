import { readFileSync } from 'node:fs';
import { StringCursor } from '../parser/parser.js';
import type { Program } from '../parser/statements/index.js';
import
{
    augmentResults,
    DefaultPipelineContext,
    PipelineRunner,
    registerModuleDependencies,
    type ModuleDependencies,
    type PhaseName,
    type PipelineRunResult,
} from '../pipeline/index.js';
import { CompilationTarget, type CompilationOptions } from './types.js';
import type { CompiledModuleInfo, ImportInfo } from './semantic/plugins/resolve-import/root.js';

/** what a module imports at runtime (as opposed to only for its types) */
export function hasRuntimeImport(importInfo: ImportInfo): boolean
{
    return importInfo.imports.length === 0 || importInfo.imports.some(specifier => !specifier.typeOnly);
}

/** a step on a parsed module: its path, its program and the module table of the compilation */
export type ParsedModuleHook = (modulePath: string, program: Program, modules: object, target: CompilationTarget | null | undefined) => void;

export type ModuleRecord<TNative = any> = PipelineRunResult<CompiledModuleInfo<TNative>>;

/** a module that is not a file (`std:libc`): the record it has instead of a parsed program */
export interface VirtualModuleProvider
{
    handles(modulePath: string): boolean;
    create(modulePath: string, options: CompilationOptions<any>): ModuleRecord;
}

/**
 * Owns the modules of one compilation (the `compiledModules` table) and advances them through the phases.
 *
 * A module is a record that is created, parsed and then advanced phase by phase, on demand:
 * - `advance(path, 'parse')` is a parse-only load: it always returns a real program, whatever the importer is doing;
 * - `advance(path, phase)` runs the phases the module has not executed yet, up to `phase`;
 * - before a phase that declares `imports` runs on a module (see `PipelinePhaseConfig`), the runner asks the
 *   scheduler to bring the runtime imports of that module to the declared phase.
 * A module that is already running a pipeline is never started again: an import cycle is tolerated, not waited for.
 *
 * The scheduler knows no phase name: phases and their requirements come from the extensions.
 */
export class ModuleScheduler<TNative = any> implements ModuleDependencies
{
    private static readonly virtualModules: VirtualModuleProvider[] = [];

    /** registers a provider of modules that are not files */
    public static registerVirtualModules(provider: VirtualModuleProvider): void
    {
        ModuleScheduler.virtualModules.push(provider);
    }

    private static readonly parsedHooks: ParsedModuleHook[] = [];

    /** registers a step that runs on every module right after it is parsed, before any phase sees it */
    public static registerParsedHook(hook: ParsedModuleHook): void
    {
        ModuleScheduler.parsedHooks.push(hook);
    }

    private static readonly schedulers = new WeakMap<object, ModuleScheduler>();

    /** the scheduler of the module table of `options` (created on first use) */
    public static of<TNative>(options: CompilationOptions<TNative>): ModuleScheduler<TNative>
    {
        options.compiledModules ??= new Map();
        let scheduler = ModuleScheduler.schedulers.get(options.compiledModules);
        if (!scheduler)
        {
            scheduler = new ModuleScheduler(options.compiledModules);
            ModuleScheduler.schedulers.set(options.compiledModules, scheduler);
            registerModuleDependencies(options.compiledModules, scheduler);
        }
        return scheduler;
    }

    private readonly running = new Set<string>();
    /** the options of the compilation, with their phases: a lookup that has none (a lazy declaration) advances modules with these */
    private fullOptions: CompilationOptions<TNative> | undefined;

    private constructor(private readonly modules: Map<string, ModuleRecord<TNative>>) { }

    enter(modulePath: string): boolean
    {
        if (this.running.has(modulePath))
            return false;
        this.running.add(modulePath);
        return true;
    }

    exit(modulePath: string): void
    {
        this.running.delete(modulePath);
    }

    isRunning(modulePath: string): boolean
    {
        return this.running.has(modulePath);
    }

    satisfyImports(modulePath: string, phase: PhaseName | 'last', options: CompilationOptions<TNative>): PipelineRunResult | undefined
    {
        const imports = this.modules.get(modulePath)?.output?.imports;
        if (!imports)
            return undefined;

        let failure: PipelineRunResult | undefined;
        for (const info of Object.values(imports))
        {
            if (options.target === CompilationTarget.JavaScript && info.importPath.startsWith('node:'))
                continue;
            if (info.resolvedPath === modulePath || !hasRuntimeImport(info) || this.running.has(info.resolvedPath))
                continue;
            const dependency = this.advance(info.resolvedPath, phase, options);
            if (!dependency.success)
            {
                failure ??= { success: false, canContinue: dependency.canContinue, diagnostics: [], executedPhases: {} };
                augmentResults(failure, dependency);
            }
        }
        return failure;
    }

    /**
     * Brings the module `modulePath` to `target` (`'last'`: the last phase of the compilation), loading it first if needed.
     * Returns the module's record (its `output` is the `CompiledModuleInfo`).
     */
    advance(modulePath: string, target: PhaseName | 'last', options: CompilationOptions<TNative>): ModuleRecord<TNative>
    {
        options = this.withPhases(options);
        const record = this.modules.get(modulePath) ?? this.load(modulePath, options);

        // a module may be known without having been parsed (a record registered by a compile or a language service run)
        if (!record.executedPhases.parse && !this.running.has(modulePath) && record.success && !ModuleScheduler.isVirtual(modulePath, options))
            this.parse(modulePath, record, options);

        if (target === 'parse' || !record.success || !record.output?.program || this.running.has(modulePath) || ModuleScheduler.isVirtual(modulePath, options))
            return record;

        const all = (options.allPhases ?? options.phases ?? []).filter(phase => phase !== 'parse');
        const until = target === 'last' ? all.length - 1 : all.indexOf(target);
        const remaining = all.slice(0, until + 1).filter(phase => !(phase in record.executedPhases));
        if (!remaining.length)
            return record;

        const result = new PipelineRunner({
            ...options,
            isScript: false,
            phases: remaining,
            allPhases: all,
            source: modulePath,
            compiledModules: this.modules,
        }).run(record.output.program, record as never, true);

        const generated = result.output;
        if (result.success && record.output)
        {
            if (remaining.includes('emit') && generated !== undefined)
                record.output.generated = generated;
            if (remaining.includes('emit') && generated && typeof generated === 'object' && 'kind' in generated && generated.kind === 'module')
                record.output.ir = generated;
            record.output.lastPhase = (record as unknown as DefaultPipelineContext<PhaseName>).currentPhase;
        }
        return record;
    }

    private withPhases(options: CompilationOptions<TNative>): CompilationOptions<TNative>
    {
        if (options.phases)
        {
            this.fullOptions = options;
            return options;
        }
        return this.fullOptions ? { ...this.fullOptions, ...options, phases: this.fullOptions.phases } : options;
    }

    private static isVirtual(modulePath: string, _options?: CompilationOptions<any>): boolean
    {
        return ModuleScheduler.virtualModules.some(provider => provider.handles(modulePath));
    }

    /** registers the record of a module: a virtual one, or an empty one that `parse` fills */
    private load(modulePath: string, options: CompilationOptions<TNative>): ModuleRecord<TNative>
    {
        for (const provider of ModuleScheduler.virtualModules)
        {
            if (provider.handles(modulePath))
            {
                const virtual = provider.create(modulePath, options) as ModuleRecord<TNative>;
                this.modules.set(modulePath, virtual);
                return virtual;
            }
        }

        const record = new DefaultPipelineContext<PhaseName>(options.phases?.[0] ?? 'parse', {}) as unknown as ModuleRecord<TNative>;
        record.output = {
            program: { statementKind: 'program', statements: [] },
            imports: {},
            exports: {},
            lastPhase: options.phases?.[0],
        };
        this.modules.set(modulePath, record);
        this.parse(modulePath, record, options);
        return record;
    }

    /** the parse-only step: reads the file and parses it into the record, running no other phase */
    private parse(modulePath: string, record: ModuleRecord<TNative>, options: CompilationOptions<TNative>): void
    {
        const context = record as unknown as DefaultPipelineContext<PhaseName>;
        let text: string;
        try
        {
            text = readFileSync(modulePath, { encoding: 'utf-8' });
        }
        catch (e)
        {
            if ((e as { code?: unknown } | undefined)?.code === 'ENOENT')
            {
                context.reportRecoverableErrorWithCode(modulePath, 'No such module could be found named ' + modulePath);
                return;
            }
            throw e;
        }

        const parsed = new PipelineRunner({
            ...options,
            isScript: false,
            phases: ['parse'],
            allPhases: options.allPhases ?? options.phases,
            source: modulePath,
            compiledModules: this.modules,
        }).run<Program>(new StringCursor(text, modulePath), context as never);

        augmentResults(record, parsed);
        if (parsed.success && record.output)
        {
            record.output.lastPhase = 'parse';
            for (const hook of ModuleScheduler.parsedHooks)
                hook(modulePath, record.output.program, this.modules, options.target);
        }
    }
}
