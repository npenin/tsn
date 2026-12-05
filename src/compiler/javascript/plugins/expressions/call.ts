import { CallExpression } from '../../../../parser/expressions/call-expression.js';
import { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType, propertyAccess, isArrowFunction } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class CallExpressionPlugin extends JavaScriptExpressionPlugin<LocatedASTNode>
{
    matches(node: LocatedASTNode): node is LocatedASTNode
    {
        return node instanceof CallExpression || hasExpressionType(node, ExpressionType.CallExpression);
    }

    emit(node: LocatedASTNode, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const call = node as unknown as { source?: unknown; method: unknown; optional: boolean; optionalCallee?: boolean; arguments: unknown[] };
        const dynamicImport = !call.source
            && (call.method instanceof ConstantExpression || hasExpressionType(call.method, ExpressionType.ConstantExpression))
            && (call.method as ConstantExpression<unknown>).value === 'import';
        const callee = dynamicImport
            ? 'import'
            : call.source
                ? propertyAccess(root, context, call.source, call.method, call.optional && !call.optionalCallee, false)
                : root.expression(call.method, context);
        const callable = !call.source && isArrowFunction(call.method) ? `(${callee})` : callee;
        const optionalCall = call.optionalCallee || (!call.source && call.optional);
        return context.pass(`${callable}${optionalCall ? '?.' : ''}(${call.arguments.map(argument => root.expression(argument, context)).join(', ')})`);
    }
}
