import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class CommentExpressionPlugin extends JavaScriptExpressionPlugin<LocatedASTNode>
{
    matches(node: LocatedASTNode): node is LocatedASTNode
    {
        return 'type' in node && node.type === 'comment';
    }

    emit(node: LocatedASTNode, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        return context.pass('');
    }
}
