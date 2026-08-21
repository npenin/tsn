import type { BlockStatement, Statement } from '../../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { checkDrops } from './ownership-utils.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class OwnershipBlockStatementWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & BlockStatement<Located & Statement>, LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
        function (expression: LocatedASTNode): expression is Located & (BlockStatement<Located & Statement>)
        {
            return 'statementKind' in expression && expression.statementKind === 'block';
        },
        function (
            block: Located & (BlockStatement<Located & Statement>),
            context: OwnershipContext<any>,
            walker: OwnershipAnalyzer<any>
        )
        {
            const scope = context.enterScope(block);
            for (const stmt of block.statements)
            {
                augmentResults(context, walker.ownership(stmt, context, walker));
            }
            checkDrops(scope);
            context.exitScope(block);
            return context;
        })
{
}
