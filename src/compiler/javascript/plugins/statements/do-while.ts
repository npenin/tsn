import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { DoWhileStatement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class DoWhileStatementPlugin extends JavaScriptStatementPlugin<Located & DoWhileStatement>
{
    matches(node: LocatedASTNode): node is Located & DoWhileStatement
    {
        return 'statementKind' in node && node.statementKind === 'do-while';
    }

    emit(node: Located & DoWhileStatement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const depth = context.depth;
        const pad = '    '.repeat(depth);
        const loop = node;
        return context.pass(`${pad}do ${root.statement(loop.body, context, depth).trimStart()} while (${root.expression(loop.condition, context)});`);
    }
}
