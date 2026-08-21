import type { ASTNode, UnaryExpression, ExpressionLite, LocatedASTNode, Located } from '../../../../index.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { checkBorrow } from './ownership-utils.js';

export class OwnershipUnaryExpressionWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & UnaryExpression, LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
        function (expression: LocatedASTNode): expression is Located & (UnaryExpression)
        {
            return 'type' in expression && expression.type === ExpressionType.UnaryExpression;
        },
        function (
            expr: UnaryExpression,
            context: OwnershipContext<any>,
            _walker: OwnershipAnalyzer<any>
        )
        {
            checkBorrow(expr.operand as Located & (ExpressionLite), context);
            return context;
        })
{
}
