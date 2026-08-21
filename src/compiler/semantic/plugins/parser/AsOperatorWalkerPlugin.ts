import type { BinaryExpression } from '../../../../parser/expressions/binary-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { type AnalysisResult } from '../../../../shared/SemanticAnalyzer.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class AsOperatorWalkerPlugin<TType, TContext extends AnalysisResult>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, BinaryExpression<ExpressionLite>>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is BinaryExpression<ExpressionLite>
    {
        return 'type' in expression
            && expression.type === ExpressionType.BinaryExpression
            && (expression as BinaryExpression<ExpressionLite>).operator === 'as';
    }

    walk(expression: BinaryExpression<ExpressionLite>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        // right is not walked as it is a type
        return augmentResults(context, composer.walk(expression.left, context, composer));
    }
}
