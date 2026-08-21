import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, WhileStatement } from '../../../../parser/statements/index.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { checkBorrow } from './ownership-utils.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class OwnershipWhileStatementWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & WhileStatement, LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
        function (expression: LocatedASTNode): expression is Located & (WhileStatement)
        {
            return 'statementKind' in expression && expression.statementKind === 'while';
        },
        function (
            statement: Located & (WhileStatement),
            context: OwnershipContext<any>,
            walker: OwnershipAnalyzer<any>
        )
        {
            checkBorrow(statement.condition, context);
            augmentResults(context, walker.ownership(statement.body, context, walker));
            return context;
        })
{
}
