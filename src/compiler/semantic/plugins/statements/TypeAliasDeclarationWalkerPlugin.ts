import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { TypeAliasDeclaration } from '../../../plugins/statements/type-alias-declaration.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class TypeAliasDeclarationWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, TypeAliasDeclaration<any>>
{
    can_walk(expression: ExpressionLite | Statement): expression is TypeAliasDeclaration<any>
    {
        return 'statementKind' in expression && expression.statementKind === 'type-alias-declaration';
    }

    walk(_statement: TypeAliasDeclaration<any>, _context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        return _context;
        // return composer.walk(_statement.type, _context, composer);
    }
}
