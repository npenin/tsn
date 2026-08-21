import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, ExpressionStatement } from '../../../../parser/statements/index.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class ExpressionStatementWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ExpressionStatement>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is ExpressionStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'expression';
    }

    walk(statement: ExpressionStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        return composer.walk(statement.expression, context, composer);
    }
}
