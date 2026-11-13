import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { InstantiateExpression } from '../../../../parser/expressions/instantiate-expression.js';
import type { AsExpression } from '../../../../parser/plugins/as-operator-plugin.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';


export class AsExpressionWalkerPlugin<TType>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, AsExpression<TType>>
{

    can_walk(expression: ExpressionLite | Statement): expression is AsExpression<TType>
    {
        return 'type' in expression && expression.type === 'as';
    }

    walk(expression: AsExpression<TType>, context: PipelineContext<any>, composer?: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        return augmentResults(context, composer?.walk(expression.left, context, composer))//, composer?.walk(expression.right, context, composer));
    }
}

export class InstantiateExpressionWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, InstantiateExpression>
{

    can_walk(expression: ExpressionLite | Statement): expression is InstantiateExpression
    {
        return 'type' in expression && expression.type === 'instantiate';
    }

    walk(expression: InstantiateExpression, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        // keep the `new` wrapper: replacing it by its call would turn `new A().m()` into `A().m()`
        const result = composer.walk(expression.callExpression, context, composer);
        if (result?.output && (result.output as { type?: string }).type === 'call')
            (expression as { callExpression: unknown }).callExpression = result.output;
        return augmentResults(context, result);
    }
}
