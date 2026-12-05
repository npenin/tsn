import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { UnaryExpression } from '../../../../parser/expressions/unary-expression.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class UnaryExpressionPlugin extends JavaScriptExpressionPlugin<UnaryExpression>
{
    matches(node: LocatedASTNode): node is UnaryExpression
    {
        return node instanceof UnaryExpression || hasExpressionType(node, ExpressionType.UnaryExpression);
    }

    emit(node: UnaryExpression, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const unary = node;
        const operator = String(unary.operator);
        return context.pass(unary.prefix !== false
            ? `${operator}${/^[A-Za-z_$]/.test(operator) ? ' ' : ''}${root.expression(unary.operand, context)}`
            : `${root.expression(unary.operand, context)}${operator}`);
    }
}
