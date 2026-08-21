import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { ExportDeclaration } from '../../../plugins/statements/export-declaration.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class ExportDeclarationWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ExportDeclaration>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is ExportDeclaration
    {
        return 'statementKind' in expression && expression.statementKind === 'export-declaration';
    }

    walk(statement: ExportDeclaration, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        if (statement.declaration)
            composer.walk(statement.declaration, context, composer);
        return context;
    }
}
