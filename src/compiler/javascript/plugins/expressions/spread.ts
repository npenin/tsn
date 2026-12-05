import { SpreadExpression } from '../../../../parser/expressions/spread-expression.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class SpreadExpressionPlugin extends JavaScriptExpressionPlugin<SpreadExpression<unknown>>
{
    matches(node: LocatedASTNode): node is SpreadExpression<unknown>
    {
        return node instanceof SpreadExpression || hasExpressionType(node, 'spread');
    }

    emit(node: SpreadExpression<unknown>, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        return context.pass(`...${root.expression(node.source, context)}`);
    }
}
