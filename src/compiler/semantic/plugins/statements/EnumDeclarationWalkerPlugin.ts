import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { EnumDeclaration } from '../../../plugins/statements/enum-declaration.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class EnumDeclarationWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, EnumDeclaration>
{
    readonly pluginTypes = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is EnumDeclaration
    {
        return 'statementKind' in expression && expression.statementKind === 'enum-declaration';
    }

    walk(_statement: EnumDeclaration, _context: PipelineContext<any>): PipelineRunResult<any>
    {
        return _context;
    }
}
