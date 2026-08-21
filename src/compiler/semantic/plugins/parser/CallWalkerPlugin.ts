import type { CallExpression } from '../../../../parser/expressions/call-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { type AnalysisResult } from '../../../../shared/SemanticAnalyzer.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class CallWalkerPlugin<TType, TContext extends AnalysisResult>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, CallExpression<any, any>>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is CallExpression<any, any>
    {
        return 'type' in expression && expression.type === ExpressionType.CallExpression;
    }

    walk(expression: CallExpression<any, any>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        if (expression.source)
            augmentResults(context, composer.walk(expression.source, context, composer));

        for (const arg of expression.arguments)
            augmentResults(context, composer.walk(arg, context, composer));

        return context;
    }
}
