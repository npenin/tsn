import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import { block } from '../../syntax.js';
import type { BlockStatement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class JavaScriptBlockStatementPlugin extends JavaScriptStatementPlugin<Located & BlockStatement>
{
    matches(node: LocatedASTNode): node is Located & BlockStatement
    {
        return 'statementKind' in node && node.statementKind === 'block';
    }

    emit(node: Located & BlockStatement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const depth = context.depth;
        const pad = '    '.repeat(depth);
        return context.pass(`${pad}${block(node, root, context, [], depth)}`);
    }
}
