import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, SwitchStatement } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class SwitchStatementWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, SwitchStatement>
{
    can_walk(expression: ExpressionLite | Statement): expression is SwitchStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'switch';
    }

    walk(statement: SwitchStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        augmentResults(context, composer.walk(statement.expression, context, composer));
        for (const caseClause of statement.cases)
        {
            if (caseClause.pattern)
                augmentResults(context, composer.walk(caseClause.pattern, context, composer));
            for (const stmt of caseClause.body)
            {
                augmentResults(context, composer.walk(stmt, context, composer));
            }
        }
        return context;
    }
}
