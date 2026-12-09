import { BinaryExpression } from '../../../../parser/expressions/binary-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType, assignmentOperand } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class BinaryExpressionPlugin extends JavaScriptExpressionPlugin<BinaryExpression>
{
    matches(node: LocatedASTNode): node is BinaryExpression
    {
        return node instanceof BinaryExpression || hasExpressionType(node, ExpressionType.BinaryExpression);
    }

    emit(node: BinaryExpression, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const bare = context.bare;
        const binary = node;
        if (binary.operator === 'as' || binary.operator === 'satisfies')
            return context.pass(root.expression(binary.left, context));
        const result = `${assignmentOperand(binary.left, root, context)} ${binary.operator} ${assignmentOperand(binary.right, root, context)}`;
        return context.pass(bare ? result : `(${result})`);
    }
}
