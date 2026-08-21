import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { IfStatement } from '../../../../parser/statements/index.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { checkBorrow } from './ownership-utils.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class OwnershipIfStatementWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & IfStatement, LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
        function (expression: LocatedASTNode): expression is Located & (IfStatement)
        {
            return 'statementKind' in expression && expression.statementKind === 'if';
        },
        function (
            statement: Located & (IfStatement),
            context: OwnershipContext<any>,
            walker: OwnershipAnalyzer<any>
        )
        {
            checkBorrow(statement.condition, context);
            augmentResults(context, walker.ownership(statement.thenBranch, context, walker));
            if (statement.elseBranch)
            {
                augmentResults(context, walker.ownership(statement.elseBranch, context, walker));
            }
            return context;
        })
{
}
