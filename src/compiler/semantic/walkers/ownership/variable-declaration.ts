import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { VariableDeclaration } from '../../../../parser/statements/index.js';
import type { OwnershipContext, OwnershipAnalyzer } from '../../ownership.js';
import { extendWalker, type PhaseSupport } from '../../../../pipeline/types.js';
import { checkMove } from './ownership-utils.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class OwnershipVariableDeclarationWalkerPlugin
    extends extendWalker<'ownership', OwnershipContext<any>, LocatedASTNode, Located & VariableDeclaration<any>, LocatedASTNode, LocatedASTNode, Located & (ExpressionLite), OwnershipAnalyzer<any>>('ownership',
        function (expression: LocatedASTNode): expression is Located & (VariableDeclaration<any>)
        {
            return 'statementKind' in expression && expression.statementKind === 'variable-declaration';
        },
        function (
            statement: Located & (VariableDeclaration<any>),
            context: OwnershipContext<any>
        )
        {
            if (statement.initializer)
            {
                checkMove(statement.initializer, context);
            }
            return context.pass(statement);
        })
    implements PhaseSupport<'ownership', OwnershipContext<any>, LocatedASTNode, Located & VariableDeclaration<any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, OwnershipAnalyzer<any>>
{
}
