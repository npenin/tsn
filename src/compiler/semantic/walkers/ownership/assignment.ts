import type { ASTNode, ExpressionLite, Located, LocatedASTNode } from '../../../../index.js';
import type { AssignmentExpression } from '../../../../parser/expressions/assignment-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { checkMove } from './ownership-utils.js';

export class OwnershipAssignmentExpressionWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & (AssignmentExpression)
        , LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
            function (expression: ASTNode): expression is Located & (AssignmentExpression)
            {
                return 'type' in expression && expression.type === ExpressionType.AssignmentExpression;
            },
            function (
                expr: Located & (AssignmentExpression),
                context: OwnershipContext<any>,
                _walker: OwnershipAnalyzer<any>
            )
            {
                checkMove(expr.right, context);
                return context.pass(expr);
            })
{
}
