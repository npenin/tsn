import type { NarrowingFact } from '../compiler/semantic/plugins/type-inference/_narrowing.js';
import type { Type } from '../compiler/semantic/plugins/type-inference/_types.js';
import type { PhaseName, PipelineContext, ScopeInit } from '../index.js';
import type { ExpressionLite } from '../parser/expressions/expression.js';
import { DefaultPipelineContextWithScope } from '../pipeline/context.js';
import type { ISemanticContext } from './ISemanticContext.js';


export class SemanticContext<TPhase extends PhaseName, TType>
    extends DefaultPipelineContextWithScope<TPhase, TType>
    implements ISemanticContext<TType>
{
    public success: boolean = true;
    private readonly typeMap: WeakMap<ExpressionLite, Type<TType>> = new WeakMap();

    constructor(phase: TPhase, scopes: ScopeInit<TType>, executedPhases: { [key in PhaseName]?: PipelineContext<key> })
    {
        super(phase, scopes, executedPhases);
    }


    addUpcomingFact(fact: NarrowingFact<TType>)
    {
        this.currentScope.facts.push(fact);
    }
    takeUpcomingFact()
    {
        return this.currentScope.facts.splice(0, this.currentScope.facts.length);
    }

    // reportRecoverableError(message: string, span?: { line: number; column: number; }) { this.errors.push({ message, ...span }); this.success = false; return this; }
    // reportWarning(message: string, span?: { line: number; column: number; }) { this.warnings.push({ message, ...span }); return this; }
    getType(expr: ExpressionLite) { return this.typeMap.get(expr); }
    setType(expr: ExpressionLite, type: Type<TType>)
    {
        // `x!` outlives a second typing of `x` (a template part is typed again once converted to a string)
        const asserted = (expr as { assertedPresent?: boolean }).assertedPresent && type.kind === 'union';
        return this.typeMap.set(expr, asserted ? withoutAbsent(type) : type);
    }
}

function withoutAbsent<TType>(type: Type<TType>): Type<TType>
{
    const union = type as Extract<Type<TType>, { kind: 'union' }>;
    const members = union.members.filter(member => !(member.kind === 'primitive' && (member.name === 'undefined' || member.name === 'null')));
    return members.length === 1 ? members[0]! : { ...union, members };
}
