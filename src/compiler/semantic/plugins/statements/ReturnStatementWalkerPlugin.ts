import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, ReturnStatement } from '../../../../parser/statements/index.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class ReturnStatementWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ReturnStatement>
{
    can_walk(expression: ExpressionLite | Statement): expression is ReturnStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'return';
    }

    walk(statement: ReturnStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        if (statement.value)
            return composer.walk(statement.value, context, composer);
        return context;
    }
}
