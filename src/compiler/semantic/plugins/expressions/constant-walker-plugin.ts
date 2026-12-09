import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import type { ExpressionLite } from "../../../../parser/expressions/expression.js";
import type { Statement } from "../../../../parser/statements/index.js";
import type { PluginType } from "../../../../shared/plugin.js";
import type { ConstantExpression } from '../../../../parser/expressions/index.js';

export class ConstantWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ConstantExpression<any>>
{
    phases: readonly ["walker", ...PluginType[]] = ['walker'];
    can_walk(expression: ExpressionLite | Statement): expression is ConstantExpression<any>
    {
        return 'type' in expression && expression.type === 'const';
    }
    walk(expression: ConstantExpression<any>, context: PipelineContext<any>): PipelineRunResult<any>
    {
        // Comments don't affect semantics, so we can ignore them in the walker
        return context;
    }

}