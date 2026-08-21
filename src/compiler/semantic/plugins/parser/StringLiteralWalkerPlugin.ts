import type { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class StringLiteralWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ConstantExpression<string>>
{
    readonly pluginTypes = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is ConstantExpression<string>
    {
        return 'type' in expression
            && expression.type === ExpressionType.ConstantExpression
            && typeof (expression as ConstantExpression<any>).value === 'string';
    }

    walk(_expression: ConstantExpression<string>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        return context;
    }
}
