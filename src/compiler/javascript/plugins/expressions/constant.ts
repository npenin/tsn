import { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType, sourceStringLiteral } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

/** a number in the base it was written in */
function numberLiteral(value: number, radix = 10): string
{
    const prefix = radix === 16 ? '0x' : radix === 2 ? '0b' : '';
    return `${prefix}${value.toString(radix)}`;
}

export class ConstantExpressionPlugin extends JavaScriptExpressionPlugin<ConstantExpression<unknown>>
{
    matches(node: LocatedASTNode): node is ConstantExpression<unknown>
    {
        return node instanceof ConstantExpression || hasExpressionType(node, ExpressionType.ConstantExpression);
    }

    emit(node: ConstantExpression<unknown>, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const { sourceText, tokens: commentTokens } = context;
        const constant = node as ConstantExpression<unknown> & { isNull?: boolean };
        if (constant.isNull)
            return context.pass('null');

        switch (typeof constant.value)
        {
            case 'string':
                return context.pass(sourceStringLiteral(constant.value, constant, sourceText, commentTokens));
            case 'number':
                return context.pass(numberLiteral(constant.value, (constant as unknown as { radix?: number }).radix));
            default:
                return context.pass(String(constant.value));
        }
    }
}
