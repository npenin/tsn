import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, ForStatement } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class ForStatementWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ForStatement>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is ForStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'for';
    }

    walk(statement: ForStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        switch (statement.loopType)
        {
            case 'for-of':
                augmentResults(context, composer.walk(statement.iterable, context, composer));
                break;
            case 'for-in':
                augmentResults(context, composer.walk(statement.object, context, composer));
                break;
            case 'traditional':
            default:
                if (statement.initializer)
                    augmentResults(context, composer.walk(statement.initializer, context, composer));
                if (statement.condition)
                    augmentResults(context, composer.walk(statement.condition, context, composer));
                if (statement.increment)
                    augmentResults(context, composer.walk(statement.increment, context, composer));
                break;
        }
        return augmentResults(context, composer.walk(statement.body, context, composer));
    }
}
