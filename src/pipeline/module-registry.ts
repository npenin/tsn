import type { PhaseName, PipelineRunResult } from './types.js';

/**
 * What the pipeline runner needs from whoever owns the modules of a compilation:
 * make the imports of a module reach a phase before a phase that requires it runs, and know which modules are mid-pipeline.
 * The implementation (`ModuleScheduler`) lives with the compiler; the runner only knows this contract.
 */
export interface ModuleDependencies
{
    /** advances the runtime imports of `modulePath` to `phase` (`'last'`: the last phase); returns the failure to report, if any */
    satisfyImports(modulePath: string, phase: PhaseName | 'last', options: unknown): PipelineRunResult | undefined;
    /** a pipeline starts on `modulePath`; `false` when it is already running (a re-entrant start) */
    enter(modulePath: string): boolean;
    exit(modulePath: string): void;
}

const schedulers = new WeakMap<object, ModuleDependencies>();

/** the scheduler of the module table `modules` (a `compiledModules` map), if one was registered */
export function getModuleDependencies(modules: object | undefined): ModuleDependencies | undefined
{
    return modules ? schedulers.get(modules) : undefined;
}

export function registerModuleDependencies(modules: object, dependencies: ModuleDependencies): void
{
    schedulers.set(modules, dependencies);
}
