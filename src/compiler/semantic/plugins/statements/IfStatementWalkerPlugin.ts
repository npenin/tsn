import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, IfStatement } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class IfStatementWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, IfStatement>
{
    can_walk(expression: ExpressionLite | Statement): expression is IfStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'if';
    }

    walk(statement: IfStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        augmentResults(context, composer.walk(statement.condition, context, composer));
        augmentResults(context, composer.walk(statement.thenBranch, context, composer));
        if (statement.elseBranch)
            augmentResults(context, composer.walk(statement.elseBranch, context, composer));

        return context;
    }
}
