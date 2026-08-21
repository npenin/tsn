import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { ImportDeclaration } from '../../../plugins/statements/import-declaration.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class ImportDeclarationWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ImportDeclaration>
{
    can_walk(expression: ExpressionLite | Statement): expression is ImportDeclaration
    {
        return 'statementKind' in expression && expression.statementKind === 'import-declaration';
    }

    walk(_statement: ImportDeclaration, _context: PipelineContext<any>): PipelineRunResult
    {
        return _context;
    }
}
