import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, WhileStatement } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class WhileStatementWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, WhileStatement>
{
    can_walk(expression: ExpressionLite | Statement): expression is WhileStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'while';
    }

    walk(statement: WhileStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        return augmentResults(augmentResults(context,
            composer?.walk(statement.condition, context, composer)),
            composer?.walk(statement.body, context, composer));
    }
}
