import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

/** an instantiated generic (`identity<number>`): the type arguments are erased */
export class GenericExpressionPlugin extends JavaScriptExpressionPlugin<LocatedASTNode & { source: unknown }>
{
    matches(node: LocatedASTNode): node is LocatedASTNode & { source: unknown }
    {
        return 'type' in node && node.type === 'generic' && 'source' in node;
    }

    emit(node: LocatedASTNode & { source: unknown }, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        return context.pass(root.expression(node.source, context));
    }
}
