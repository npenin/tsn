import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, VariableDeclaration } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class VariableDeclarationWalkerPlugin<TType>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, VariableDeclaration<TType>>
{
    can_walk(expression: ExpressionLite | Statement): expression is VariableDeclaration<TType>
    {
        return 'statementKind' in expression &&
            expression.statementKind === 'variable-declaration';
    }

    walk(statement: VariableDeclaration<TType>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        if (statement.declaredType)
            augmentResults(context, composer.walk(statement.declaredType as any, context, composer));
        if (statement.initializer)
            augmentResults(context, composer.walk(statement.initializer, context, composer));

        return context;
    }
}
