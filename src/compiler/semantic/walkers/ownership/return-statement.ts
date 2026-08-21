import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { ReturnStatement } from '../../../../parser/statements/index.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { checkMove } from './ownership-utils.js';

export class OwnershipReturnStatementWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & ReturnStatement, LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
        function (expression: LocatedASTNode): expression is Located & (ReturnStatement)
        {
            return 'statementKind' in expression && expression.statementKind === 'return';
        },
        function (
            statement: Located & (ReturnStatement),
            context: OwnershipContext<any>,
            _walker: OwnershipAnalyzer<any>
        )
        {
            if (statement.value)
            {
                checkMove(statement.value, context);
            }
            return context;
        })
{
}
