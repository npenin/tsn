import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { AnalysisResult } from '../../../../shared/SemanticAnalyzer.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class IdentifierWalkerPlugin<TType, TContext extends AnalysisResult>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ParameterExpression<any>>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is ParameterExpression<any>
    {
        return 'type' in expression && expression.type === ExpressionType.ParameterExpression;
    }

    walk(expression: ParameterExpression<any>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        return context;
    }
}
