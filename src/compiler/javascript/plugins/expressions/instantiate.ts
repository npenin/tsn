import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { InstantiateExpression } from '../../../../parser/expressions/instantiate-expression.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType, propertyAccess } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class InstantiateExpressionPlugin extends JavaScriptExpressionPlugin<InstantiateExpression>
{
    matches(node: LocatedASTNode): node is InstantiateExpression
    {
        return node instanceof InstantiateExpression || hasExpressionType(node, ExpressionType.Instantiate);
    }

    emit(node: InstantiateExpression, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const call = (node as InstantiateExpression).callExpression;
        const callee = call.source
            ? propertyAccess(root, context, call.source, call.method, false, false)
            : root.expression(call.method, context);
        return context.pass(`new ${callee}(${call.arguments.map(argument => root.expression(argument, context)).join(', ')})`);
    }
}
