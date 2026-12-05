import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { TypedLambdaExpression } from '../../../../parser/expressions/lambda-expression.js';
import { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType, isBlockStatement, block } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class LambdaExpressionPlugin extends JavaScriptExpressionPlugin<TypedLambdaExpression<(...args: unknown[]) => unknown>>
{
    matches(node: LocatedASTNode): node is TypedLambdaExpression<(...args: unknown[]) => unknown>
    {
        return node instanceof TypedLambdaExpression || hasExpressionType(node, ExpressionType.LambdaExpression);
    }

    emit(node: TypedLambdaExpression<(...args: unknown[]) => unknown>, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const lambda = node;
        const params: string[] = [];
        for (const parameter of lambda.parameters as readonly unknown[])
        {
            if (parameter instanceof ParameterExpression)
                params.push(parameter.name);
            else if (parameter && typeof parameter === 'object' && 'name' in parameter)
                params.push(String(parameter.name));
        }
        const body = isBlockStatement(lambda.body)
            ? block(lambda.body, root, context)
            : root.expression(lambda.body, context);
        return context.pass(`(${params.join(', ')}) => ${body}`);
    }
}
