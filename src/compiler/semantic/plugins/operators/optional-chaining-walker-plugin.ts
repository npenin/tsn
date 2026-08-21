import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { MemberExpression } from '../../../../parser/expressions/member-expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { type AnalysisResult } from '../../../../shared/SemanticAnalyzer.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class OptionalChainingWalkerPlugin<TType, TContext extends AnalysisResult>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, MemberExpression<any, any, any>>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is MemberExpression<any, any, any>
    {
        return 'type' in expression
            && expression.type === ExpressionType.MemberExpression
            && (expression as MemberExpression<any, any, any>).optional === true;
    }

    walk(expression: MemberExpression<any, any, any>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        return augmentResults(augmentResults(context,
            composer.walk(expression.source as ExpressionLite, context, composer)),
            composer.walk(expression.member as ExpressionLite, context, composer));
    }
}
