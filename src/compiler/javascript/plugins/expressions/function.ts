import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { parameters, block } from '../../syntax.js';
import type { FunctionDeclaration } from '../../../../parser/statements/index.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class FunctionExpressionPlugin extends JavaScriptExpressionPlugin<LocatedASTNode>
{
    matches(node: LocatedASTNode): node is LocatedASTNode
    {
        return 'type' in node && node.type === 'function-declaration';
    }

    emit(node: LocatedASTNode, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const fn = node as unknown as FunctionDeclaration<unknown>;
        if (fn.isArrow)
            return context.pass(`${fn.isAsync ? 'async ' : ''}(${parameters(fn.parameters, root, context)}) => ${block(fn.body, root, context)}`);
        const name = fn.name && !fn.name.startsWith('anonymous<') ? ` ${fn.name}` : '';
        return context.pass(`${fn.isAsync ? 'async ' : ''}function${fn.isGenerator ? '*' : ''}${name}(${parameters(fn.parameters, root, context)}) ${block(fn.body, root, context)}`);
    }
}
