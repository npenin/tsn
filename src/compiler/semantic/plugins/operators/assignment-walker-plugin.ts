import type { AssignmentExpression } from '../../../../parser/expressions/assignment-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class AssignmentWalkerPlugin
    implements NoPhaseSupport<LocatedASTNode, any, PipelineContext<any>, Located & AssignmentExpression<Located & ExpressionLite>>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: LocatedASTNode): expression is Located & AssignmentExpression<Located & ExpressionLite>
    {
        return 'type' in expression && expression.type === ExpressionType.AssignmentExpression;
    }

    walk(expression: Located & AssignmentExpression<Located & ExpressionLite>, context: PipelineContext<any>, composer: NoPhaseSupport<LocatedASTNode>): PipelineRunResult<any>
    {
        return augmentResults(augmentResults(context,
            composer.walk(expression.left, context, composer)),
            composer.walk(expression.right, context, composer));
    }
}
