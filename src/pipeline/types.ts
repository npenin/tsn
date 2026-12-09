import { PluginRegistry } from "./plugin-registry.js";
import type { ASTNode, ExpressionLite, ExtensionLoader, Located, LocatedASTNode } from "../index.js";
import type { SourcePosition, SourceSpan } from "../parser/types.js";
import type { CompilationOptions } from "../compiler/types.js";

export type PhaseName = 'parse' |
    'emit' |
    'walk' |
    'inferType' |
    'resolveImport' |
    'before-target' |
    'ownership' |
    'lifetime' |
    'borrow-checker' |
    'llvm-lower' |
    'llvmInferType' |
    'llvm-stdlib-usage' |
    'llvm-string-usage' |
    'llvm-serialize' |
    'serialize'
    ;

export interface PipelineDiagnostic
{
    level: 'error' | 'warning';
    message: string;
    phase?: PhaseName | undefined;
    code?: string | undefined;
    stack?: string | undefined;
    span?: SourceSpan | undefined;
}

export function formatPosition(position: SourcePosition | undefined, withOffset?: boolean): string
{
    const result = formatLocation(position?.line, position?.column, position?.source);
    if (withOffset)
        return result + ` (${position?.offset})`;
    return result;
}

function formatLocation(line?: number, column?: number, source?: string | undefined): string
{
    if (typeof line === 'number' && typeof column === 'number')
    {
        if (source)
            return `${source}:${line}:${column}`;
        return ` at ${line}:${column}`;
    }

    if (typeof line === 'number')
    {
        if (source)
            return `${source}:${line}`;
        return ` at line ${line}`;
    }

    return '';
}

export function formatAnalysisError(error: PipelineDiagnostic, options?: CompilationOptions<any>): string
{
    const label = error.code ? `${error.code}: ${error.message}` : error.message;
    return `${label} ${formatPosition(error.span?.start, options?.debug)}\n${options?.debug ? error.stack ?? '' : ''}`;
}


export interface PipelinePhaseConfig<TPhase extends PhaseName = PhaseName>
{
    name: TPhase;
    enabled?: boolean | undefined;
    options?: Record<string, unknown> | undefined;
    root?: PhaseWalkerPlugin<TPhase>
    /**
     * What the modules a module imports at runtime must have reached before this phase runs on it:
     * a phase name, or `'last'` for the last phase of the pipeline. Unset: no requirement.
     * Dependencies are advanced on demand by the module scheduler; modules of an import cycle are skipped, not waited for.
     */
    imports?: PhaseName | 'last' | undefined;
}

export interface PipelineConfig
{
    phases: Array<PhaseName | PipelinePhaseConfig<PhaseName>>;
}

export interface PipelineContext<TPhase extends PhaseName> extends PipelineRunResult<never>
{
    diagnostics: PipelineDiagnostic[];
    currentPhase: TPhase;
    reportRecoverableError(message: string, span?: SourcePosition | SourceSpan): PipelineRunResult<any>;
    reportUnrecoverableError(message: string, span?: SourcePosition | SourceSpan): PipelineRunResult<any>;
    reportWarning(message: string, span?: SourcePosition | SourceSpan): this;
    reportRecoverableErrorWithCode(code: string, message: string, span?: SourcePosition | SourceSpan): PipelineRunResult<any>;
    reportUnrecoverableErrorWithCode(code: string, message: string, span?: SourcePosition | SourceSpan): PipelineRunResult<any>;
    reportWarningWithCode(code: string, message: string, span?: SourcePosition | SourceSpan): this;
    pass<TOutput>(output: TOutput): PipelineRunResult<TOutput>;
    clone(): PipelineContext<TPhase>;
}

export type NoPhaseSupport<Transitive, TOutput = Transitive, TContext extends PipelineContext<any> = PipelineContext<any>, TInput extends Transitive = Transitive, TPrevious = Transitive> =
    PhaseSupport<'walk', TContext, Transitive, TInput, TOutput, TOutput, TPrevious>;

export type ASTNoPhaseSupport<
    Transitive extends LocatedASTNode = LocatedASTNode,
    TOutput = Transitive,
    TContext extends PipelineContext<any> = PipelineContext<any>,
    TInput extends Transitive = Transitive,
    TPrevious extends ASTNode = ExpressionLite> =
    PhaseSupport<'walk', TContext, Transitive, TInput, TOutput, TOutput, Located & (TPrevious)>;

export function extendWalker<const TPhase extends PhaseName,
    TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>,
    TAnyInput = unknown,
    TInput extends TAnyInput = TAnyInput,
    TAnyOutput = unknown,
    TOutput extends TAnyOutput = TAnyOutput,
    TPrevious extends TAnyInput = TAnyInput,
    TRoot extends PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot> = PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, any>,
    TProto extends object = object>
    (phase: TPhase,
        canWalk: TypedIsSupported<TPhase, TContext, TAnyInput, TInput, TAnyOutput, TOutput, TPrevious, TRoot>,
        walk: SupportedWalk<TPhase, TContext, TAnyInput, TInput, TAnyOutput | void, TOutput | void, TPrevious, TRoot>
        , proto?: TProto
    ): new () => PhaseSupport<TPhase, TContext, TAnyInput, TInput, TAnyOutput, TOutput, TPrevious, TRoot>
{
    const prototype = { ...walker(phase, canWalk, walk), ...proto };
    const tmp = function ()
    {
    }

    tmp.prototype = prototype;
    return tmp as any;
}

export function walker<const TPhase extends PhaseName,
    TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>,
    TAnyInput = unknown,
    TInput extends TAnyInput = TAnyInput,
    TAnyOutput = unknown,
    TOutput extends TAnyOutput = TAnyOutput,
    TPrevious extends TAnyInput = TAnyInput,
    TRoot extends PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot> = PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, any>>
    (phase: TPhase,
        canWalk: IsSupported<TPhase, TContext, TAnyInput, TInput, TAnyOutput, TOutput, TPrevious, TRoot>,
        walk: SupportedWalk<TPhase, TContext, TAnyInput, TInput, TAnyOutput, TOutput, TPrevious, TRoot>
    )
    : PhaseSupport<TPhase, TContext, TAnyInput, TInput, TAnyOutput, TOutput, TPrevious, TRoot>
{
    return {
        [`can_${phase}`]: canWalk,
        [`${phase}`]: walk
    } as any;
}

export type PhaseWalkerPlugin<
    TPhase extends PhaseName,
    TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>,
    TAnyInput = unknown,
    TInput extends TAnyInput = TAnyInput,
    TAnyOutput = unknown,
    TOutput extends TAnyOutput = TAnyOutput,
    TPrevious = TAnyInput,
    TRoot extends PhaseWalkerPlugin<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot> = PhaseWalkerPlugin<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, any>> =
    PhaseSupport<TPhase, TContext, TAnyInput, TInput, TAnyOutput, TOutput, TPrevious, TRoot> &
    NoPhaseSupport<TAnyInput, TAnyInput, PipelineContext<any>, TInput, TPrevious> &
    {
        readonly phaseRoot?: TPhase | undefined;

        createContext?(previousContext: PipelineContext<any>, loader: ExtensionLoader<any>, options: CompilationOptions<any>): TContext;
    }


export type PhasePlugin<
    TPhase extends PhaseName,
    TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>,
    TAnyInput = unknown,
    TInput extends TAnyInput = TAnyInput,
    TAnyOutput = unknown,
    TOutput extends TAnyOutput = TAnyOutput,
    TPrevious = TAnyInput,
    TRoot extends PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot> = PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, any>>
    =
    PhaseSupport<TPhase, TContext, TAnyInput, TInput, TAnyOutput, TOutput, TPrevious, TRoot> &
    NoPhaseSupport<TAnyInput, TAnyInput, PipelineContext<any>, TInput, TPrevious>;


export type PhaseSupport<
    TPhase extends PhaseName,
    TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>,
    TAnyInput = unknown,
    TInput extends TAnyInput = TAnyInput,
    TAnyOutput = unknown,
    TOutput extends TAnyOutput = TAnyOutput,
    TPrevious = TAnyInput,
    TRoot extends PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot> = PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, any>> =
    {
        [key in `can_${TPhase}`]: IsSupported<TPhase, TContext, TAnyInput, TInput, TAnyOutput, TOutput, TPrevious, TRoot>;
    } & {
        [key in `${TPhase}`]: SupportedWalk<TPhase, TContext, TAnyInput, TInput, TAnyOutput, TOutput, TPrevious, TRoot>;
    } & {
        precedence?: number;
    };

export type IsSupported<
    TPhase extends PhaseName,
    TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>,
    TAnyInput = unknown,
    TInput extends TAnyInput = TAnyInput,
    TAnyOutput = unknown,
    TOutput extends TAnyOutput = TAnyOutput,
    TPrevious = TAnyInput,
    TRoot extends PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot> = PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, any>> =
    (node: TAnyInput, context: TContext, root: TRoot, previous?: TPrevious | undefined, minPrecedence?: number | undefined) => boolean;

export type TypedIsSupported<
    TPhase extends PhaseName,
    TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>,
    TAnyInput = unknown,
    TInput extends TAnyInput = TAnyInput,
    TAnyOutput = unknown,
    TOutput extends TAnyOutput = TAnyOutput,
    TPrevious = TAnyInput,
    TRoot extends PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot> = PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, any>> =
    (node: TAnyInput, context: TContext, root: TRoot, previous?: TPrevious | undefined, minPrecedence?: number | undefined) => node is TInput;

export type SupportedWalk<
    TPhase extends PhaseName,
    TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>,
    TAnyInput = unknown,
    TInput extends TAnyInput = TAnyInput,
    TAnyOutput = unknown,
    TOutput extends TAnyOutput = TAnyOutput,
    TPrevious = TAnyInput,
    TRoot extends PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot> = PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, any>> =
    (node: TInput, context: TContext, root: TRoot, previous?: TPrevious | undefined, minPrecedence?: number | undefined) => PipelineRunResult<TOutput>;

export interface PipelineRunResult<TOutput = unknown>
{
    success: boolean;
    canContinue: boolean;
    output?: TOutput | undefined;
    diagnostics: PipelineDiagnostic[];
    executedPhases: { [key in PhaseName]?: PipelineContext<key> };
}

export interface PipelineRunnerOptions<TPhase extends PhaseName, TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>>
    extends CompilationOptions<any>
{
    plugins?: PhaseSupport<TPhase, TContext, unknown, PipelineRunResult<unknown>>[] | undefined;
}

export abstract class PhaseHolder<TNative,
    TPhase extends PhaseName,
    TContext extends PipelineContext<TPhase> = PipelineContext<TPhase>,
    TAnyInput = unknown,
    TInput extends TAnyInput = TAnyInput,
    TAnyOutput = unknown,
    TOutput extends TAnyOutput = TAnyOutput,
    TPrevious extends TAnyInput = TAnyInput,
    TRoot extends PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot> = PhaseSupport<TPhase, TContext, TAnyInput, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, any>>
    implements NoPhaseSupport<TAnyInput, TAnyInput, TContext, TInput, TPrevious>
{
    protected pluginRegistry: PluginRegistry<TPhase, TContext, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot>;
    protected pluginOverrideRegistry: PluginRegistry<TPhase, TContext, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot>;

    constructor(protected readonly phase: TPhase)
    {
        this.pluginRegistry = new PluginRegistry(phase);
        this.pluginOverrideRegistry = new PluginRegistry(phase);
    }

    private initialized: ExtensionLoader<TNative> | undefined = undefined;

    initialize(loader: ExtensionLoader<TNative>): void
    {
        // this.pluginRegistry = loader.phasedRegistries[this.phase] as any;
        if (this.initialized)
        {
            if (this.initialized !== loader)
                throw new Error(`Plugin for phase ${this.phase} has already been initialized with a different loader`);
            return;
        }
        this.initialized = loader;
        this.firstTimeInitialize(loader);
    }

    finalize(context: TContext): PipelineRunResult<void>
    {
        return context.pass(void 0);
    }

    protected firstTimeInitialize(loader: ExtensionLoader<TNative>): void
    {
        this.pluginRegistry = loader.getPlugins<TPhase, TContext, TAnyInput, TAnyOutput, TAnyOutput, TPrevious, TRoot>(this.phase);
    }

    can_walk(expression: TAnyInput, context: PipelineContext<any>, composer: any, previous?: TPrevious): expression is TInput
    {
        return context.currentPhase == this.phase &&
            (this.pluginOverrideRegistry.can_walk(expression, context as TContext, composer, previous).length > 0 ||
                this.pluginRegistry.can_walk(expression, context as TContext, composer, previous).length > 0);
    }

    walk(expression: TAnyInput, context: PipelineContext<any>, composer: any, previous?: TPrevious | undefined): PipelineRunResult<TAnyInput>
    {
        composer ??= this as any;

        const overridePlugin = this.pluginOverrideRegistry.walker(expression, context.clone() as TContext, composer, previous);

        if (overridePlugin?.success)
            return overridePlugin.output![`${this.phase}`]?.(expression, context as TContext, composer, previous) as any ??
                (overridePlugin.output as NoPhaseSupport<TAnyInput>).walk(expression, context as TContext, composer, previous) as any;

        const basePlugin = this.pluginRegistry.walker(expression, context as TContext, composer, previous);
        if (!basePlugin?.success)
            return context;

        return this.phase in basePlugin.output! ? basePlugin.output![`${this.phase}`](expression, context as TContext, composer, previous) as any :
            (basePlugin.output as NoPhaseSupport<TAnyInput>).walk(expression, context as TContext, composer, previous) as any;
    }
}