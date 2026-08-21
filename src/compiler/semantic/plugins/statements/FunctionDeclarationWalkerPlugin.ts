import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, FunctionDeclaration } from '../../../../parser/statements/index.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class FunctionDeclarationWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, FunctionDeclaration<any>>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is FunctionDeclaration<any>
    {
        return 'statementKind' in expression && expression.statementKind === 'function-declaration';
    }

    walk(statement: FunctionDeclaration<any>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        return composer.walk(statement.body, context, composer);
    }
}
