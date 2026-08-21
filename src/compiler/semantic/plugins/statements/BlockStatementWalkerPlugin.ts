import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, BlockStatement } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class BlockStatementWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, BlockStatement>
{
    readonly pluginTypes = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is BlockStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'block';
    }

    walk(statement: BlockStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        for (const stmt of statement.statements)
        {
            augmentResults(context, composer.walk(stmt, context, composer));
        }
        return context;
    }
}
