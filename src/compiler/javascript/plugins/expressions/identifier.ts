import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class IdentifierExpressionPlugin extends JavaScriptExpressionPlugin<ParameterExpression<unknown>>
{
    matches(node: LocatedASTNode): node is ParameterExpression<unknown>
    {
        return node instanceof ParameterExpression || hasExpressionType(node, ExpressionType.ParameterExpression);
    }

    emit(node: ParameterExpression<unknown>, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        // (the parser names `null` `undefined` and marks it, see identifier-plugin.ts)
        return context.pass((node as { isNull?: boolean }).isNull ? 'null' : node.name);
    }
}
