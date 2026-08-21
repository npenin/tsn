import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { NewExpression } from '../../../../parser/expressions/new-expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';


export class NewExpressionWalkerPlugin
    implements NoPhaseSupport<LocatedASTNode, any, PipelineContext<any>, Located & NewExpression<any>>
{
    can_walk(expression: ExpressionLite | Statement): expression is NewExpression<any>
    {
        return 'type' in expression && expression.type === ExpressionType.NewExpression;
    }

    walk(expression: Located & NewExpression<any>, context: PipelineContext<any>, composer: NoPhaseSupport<LocatedASTNode>): PipelineRunResult<any>
    {
        for (const arg of expression.init)
        {
            augmentResults(context, composer.walk(arg.source as ASTNode as LocatedASTNode, context, composer));
        }
        return context.pass(expression);
    }
}
