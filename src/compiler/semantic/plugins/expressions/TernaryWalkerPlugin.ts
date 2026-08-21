import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { TernaryExpression } from '../../../../parser/expressions/ternary-expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import { type AnalysisResult } from '../../../../shared/SemanticAnalyzer.js';

export class TernaryWalkerPlugin<TType, TContext extends AnalysisResult>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, TernaryExpression<any>>
{
    readonly pluginTypes = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is TernaryExpression<any>
    {
        return 'type' in expression && expression.type === ExpressionType.TernaryExpression;
    }

    walk(expression: TernaryExpression<any>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        augmentResults(context, composer.walk(expression.first as ExpressionLite, context, composer));
        augmentResults(context, composer.walk(expression.second as ExpressionLite, context, composer));
        augmentResults(context, composer.walk(expression.third as ExpressionLite, context, composer));
        return context;
    }
}
