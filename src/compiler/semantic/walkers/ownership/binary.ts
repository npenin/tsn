import type { ASTNode, BinaryExpression, ExpressionLite, Located, LocatedASTNode } from '../../../../index.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { checkBorrow } from './ownership-utils.js';

export class OwnershipBinaryExpressionWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & BinaryExpression<any>, LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
        function (expression: LocatedASTNode): expression is Located & (BinaryExpression<any>)
        {
            return 'type' in expression && expression.type === ExpressionType.BinaryExpression;
        },
        function (
            expr: Located & (BinaryExpression<any>),
            context: OwnershipContext<any>,
            _walker: OwnershipAnalyzer<any>
        )
        {
            checkBorrow(expr.left, context);
            checkBorrow(expr.right, context);
            return context;
        })
{
}
