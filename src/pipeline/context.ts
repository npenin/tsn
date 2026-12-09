// import type { Statement } from '../compiler/llvm/plugins/operators/index.js';
import type { Statement } from '../parser/statements/index.js';
import { OwnershipState, type Scope, type SourcePosition, type SourceSpan, type TypeInfo, type VariableInfo } from '../parser/types.js';
import type { Located, LocatedASTNode } from '../shared/extensions.js';
import { formatPosition, type PhaseName, type PipelineContext, type PipelineDiagnostic, type PipelineRunResult } from './types.js';

export class DefaultPipelineContext<TPhaseName extends PhaseName> implements PipelineContext<TPhaseName>
{
    /** capturing a stack for every diagnostic is expensive (many are speculative): only for debug runs */
    static captureStacks = false;

    /** (a method: the self-compiled compiler cannot write a static field of an imported class) */
    static enableStackCapture(): void
    {
        DefaultPipelineContext.captureStacks = true;
    }

    constructor(public currentPhase: TPhaseName, public readonly executedPhases: { [key in PhaseName]?: PipelineContext<key> } = {}) { }
    clone(): DefaultPipelineContext<TPhaseName>
    {
        return Object.assign(new DefaultPipelineContext(this.currentPhase, { ...this.executedPhases }), this, { parent: this, diagnostics: [...this.diagnostics] });
    }

    pass<TOutput>(output: TOutput): PipelineRunResult<TOutput>
    {
        return {
            success: this.success,
            canContinue: true,
            output,
            diagnostics: this.diagnostics,
            executedPhases: this.executedPhases
        };
    }
    success: boolean = true;
    output?: undefined;
    canContinue: boolean = true;
    public readonly diagnostics: PipelineDiagnostic[] = [];

    reportRecoverableError(message: string, span?: SourcePosition | SourceSpan): PipelineRunResult<any>
    {
        this.addDiag({ level: 'error', message, phase: this.currentPhase, span: span && 'start' in span ? span : span ? { start: span, end: span } : undefined });
        this.success = false;
        return this;
    }

    reportUnrecoverableError(message: string, span?: SourcePosition | SourceSpan): PipelineRunResult<any>
    {
        this.addDiag({ level: 'error', message, phase: this.currentPhase, span: span && 'start' in span ? span : span ? { start: span, end: span } : undefined });
        this.success = false;
        this.canContinue = false;
        return this;
    }

    reportWarning(message: string, span?: SourcePosition | SourceSpan): this
    {
        this.addDiag({ level: 'warning' as const, message, phase: this.currentPhase, span: span && 'start' in span ? span : span ? { start: span, end: span } : undefined });
        return this;
    }
    /** the span given to a diagnostic that has none (the parser points it at the cursor) */
    defaultSpan?: () => SourceSpan;
    addDiag(arg0: Omit<PipelineDiagnostic, 'stack'>)
    {
        if (!arg0.span && this.defaultSpan)
            arg0.span = this.defaultSpan();
        if (DefaultPipelineContext.captureStacks)
        {
            Error.captureStackTrace(arg0);
            const arg = arg0 as PipelineDiagnostic;
            arg.stack = arg.message + '\n' + arg.stack?.substring(arg.stack?.indexOf('\n', arg.stack?.indexOf('\n', arg.stack?.indexOf('\n', arg.stack?.indexOf('\n', arg.message.length + 1) + 1) + 1) + 1) + 1);
        }
        this.diagnostics.push(arg0);
    }
    reportUnrecoverableErrorWithCode(code: string, message: string, span?: SourcePosition | SourceSpan): PipelineRunResult<any>
    {
        this.addDiag({ level: 'error', code, message, phase: this.currentPhase, span: span && 'start' in span ? span : span ? { start: span, end: span } : undefined });
        this.success = false;
        this.canContinue = false;
        return this;
    }
    reportRecoverableErrorWithCode(code: string, message: string, span?: SourcePosition | SourceSpan): PipelineRunResult<any>
    {
        this.addDiag({ level: 'error', code, message, phase: this.currentPhase, span: span && 'start' in span ? span : span ? { start: span, end: span } : undefined });
        this.success = false;
        return this;
    }

    reportWarningWithCode(code: string, message: string, span?: SourcePosition | SourceSpan): this
    {
        this.addDiag({ level: 'warning', code, message, phase: this.currentPhase, span: span && 'start' in span ? span : span ? { start: span, end: span } : undefined });
        return this;
    }
}

export type ScopeInit<TType> = {
    scopeMap: Map<LocatedASTNode, Scope<TType>>,
    currentScope: Scope<TType>,
    scopeStack: Scope<TType>[]
};

export class DefaultPipelineContextWithScope<TPhaseName extends PhaseName, TType> extends DefaultPipelineContext<TPhaseName>
    implements ScopeInit<TType>
{
    constructor(currentPhase: TPhaseName, scopes: ScopeInit<TType>, executedPhases: { [key in PhaseName]?: PipelineContext<key> })
    {
        super(currentPhase, executedPhases);

        this.currentScope = scopes?.currentScope ?? {
            variables: new Map<string, VariableInfo<TType>>()
        };

        if (scopes?.scopeStack)
            this.scopeStack = scopes.scopeStack;
        if (scopes?.scopeMap)
            this.scopeMap = scopes.scopeMap;
    }

    currentScope: Scope<TType>;
    scopeStack: Scope<TType>[] = [];
    public readonly scopeMap: Map<LocatedASTNode, Scope<TType>> = new Map();

    getScope(statement: LocatedASTNode): Scope<TType> | undefined
    {
        return this.scopeMap.get(statement);
    }

    enterScope(statement: LocatedASTNode): Scope<TType>
    {
        if (this.scopeMap.has(statement))
        {
            const scope = this.scopeMap.get(statement)!;
            this.scopeStack.push(scope);
            this.currentScope = scope;
            return scope;
        }

        const newScope: Scope<TType> = {
            variables: new Map<string, VariableInfo<TType>>(),
            types: new Map<string, TypeInfo<TType>>(),
            facts: [],
        };
        this.scopeStack.push(newScope);
        this.currentScope = newScope;
        this.scopeMap.set(statement, newScope);
        return newScope;
    }

    exitScope(statement: LocatedASTNode): Scope<TType>
    {
        if (!this.scopeMap.has(statement))
            throw new Error('Scope for statement not found');
        if (this.scopeMap.get(statement) !== this.currentScope)
            throw new Error('Exiting scope that is not the current scope. The last entered scope was on ' + formatPosition(this.scopeMap.entries().find(e => e[1] === this.currentScope)![0].loc?.start));
        const exitedScope = this.currentScope;
        this.scopeStack.pop();
        this.currentScope = this.scopeStack.at(-1)!;
        return exitedScope;
    }


    registerVariable(variable: Omit<VariableInfo<TType>, 'lifetime' | 'ownership' | 'borrowCount' | 'mutableBorrowed'>): void
    {
        // if (this.currentScope.variables.has(variable.name))
        // {
        //     throw new Error(`Variable ${variable.name} is already declared in the current scope`);
        // }
        this.currentScope.variables.set(variable.name, {
            ...variable,
            lifetime: { name: 'anon', scope: this.currentScope },
            ownership: OwnershipState.Owned,
            borrowCount: 0,
            mutableBorrowed: false
        });
    }

    lookupVariable<TVariable extends VariableInfo<TType> = VariableInfo<TType>>(name: string): TVariable | undefined
    {
        for (let i = this.scopeStack.length - 1; i >= 0; i--)
        {
            const scope = this.scopeStack[i]!;
            if (scope.variables.has(name))
                return scope.variables.get(name) as TVariable;
        }
        return undefined;
    }
}