import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { UnaryExpression } from '../../../../parser/expressions/unary-expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { AnalysisResult } from '../../../../shared/SemanticAnalyzer.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class UnaryOperatorWalkerPlugin<TType, TContext extends AnalysisResult>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, UnaryExpression>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is UnaryExpression
    {
        return 'type' in expression
            && expression.type === ExpressionType.UnaryExpression;
        // && (expression as UnaryExpression).operator === this.operator;
    }

    walk(expression: UnaryExpression, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        return composer.walk(expression.operand, context, composer);
    }
}
