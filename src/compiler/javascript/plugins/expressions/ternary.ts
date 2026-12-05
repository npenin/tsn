import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { TernaryExpression } from '../../../../parser/expressions/ternary-expression.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class TernaryExpressionPlugin extends JavaScriptExpressionPlugin<TernaryExpression>
{
    matches(node: LocatedASTNode): node is TernaryExpression
    {
        return node instanceof TernaryExpression || hasExpressionType(node, ExpressionType.TernaryExpression);
    }

    emit(node: TernaryExpression, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const bare = context.bare;
        const ternary = node;
        const result = `${root.expression(ternary.first, context)} ? ${root.expression(ternary.second, context)} : ${root.expression(ternary.third, context)}`;
        return context.pass(bare ? result : `(${result})`);
    }
}
