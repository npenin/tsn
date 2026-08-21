import type { ExpressionStatement } from '../../../../parser/statements/index.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { ExpressionLite } from '../../../../parser/expressions/index.js';

export class OwnershipExpressionStatementWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & ExpressionStatement, LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
        function (expression: ASTNode): expression is Located & (ExpressionStatement)
        {
            return 'statementKind' in expression && expression.statementKind === 'expression';
        },
        function (
            statement: Located & (ExpressionStatement),
            context: OwnershipContext<any>,
            walker: OwnershipAnalyzer<any>
        )
        {
            augmentResults(context, walker.ownership(statement.expression as Located & (ExpressionLite), context, walker));
            return context;
        })
{
}
