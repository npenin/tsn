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
        return walker.walk(expression.source, context, walker);
    }

}