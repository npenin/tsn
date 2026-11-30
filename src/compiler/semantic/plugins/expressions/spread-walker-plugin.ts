import type { ASTNoPhaseSupport, NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import type { ExpressionLite } from "../../../../parser/expressions/expression.js";
import type { Statement } from "../../../../parser/statements/index.js";
import type { PluginType } from "../../../../shared/plugin.js";
import type { SpreadExpression } from '../../../../parser/expressions/index.js';

export class SpreadWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, SpreadExpression<any>>
{
    phases: readonly ["walker", ...PluginType[]] = ['walker'];
    can_walk(expression: ExpressionLite | Statement): expression is SpreadExpression<any>
    {
        return 'type' in expression && expression.type === 'spread';
    }
    walk(expression: SpreadExpression<any>, context: PipelineContext<any>, walker: ASTNoPhaseSupport): PipelineRunResult<any>
    {
        const walked = walker.walk(expression.source, context, walker);
        // in `emit` the result is the value of the spread operand, for a call or literal that takes it as it is.
        // A pass that rewrites nodes puts the result back where this one was: it must stay a spread
        const phase: string = context.currentPhase;
        if (!walked.success || phase === 'emit')
            return walked;
        if (walked.output && walked.output !== expression.source)
            expression.source = walked.output as ExpressionLite;
        return context.pass(expression);
    }

}