import type { CallExpression, ExpressionLite, Located, LocatedASTNode } from '../../../../index.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { checkBorrow } from './ownership-utils.js';

export class OwnershipCallExpressionWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & CallExpression<any, any>, LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
        function (expression: LocatedASTNode): expression is Located & (CallExpression<any, any>)
        {
            return 'type' in expression && expression.type === ExpressionType.CallExpression;
        },
        function (
            expr: Located & (CallExpression<any, any>),
            context: OwnershipContext<any>,
            _walker: OwnershipAnalyzer<any>
        )
        {
            for (const arg of expr.arguments)
            {
                checkBorrow(arg as unknown as Located & (ExpressionLite), context);
            }
            return context;
        })
{
}
