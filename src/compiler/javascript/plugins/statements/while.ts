import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { WhileStatement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class WhileStatementPlugin extends JavaScriptStatementPlugin<Located & WhileStatement>
{
    matches(node: LocatedASTNode): node is Located & WhileStatement
    {
        return 'statementKind' in node && node.statementKind === 'while';
    }

    emit(node: Located & WhileStatement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const depth = context.depth;
        const pad = '    '.repeat(depth);
        const loop = node;
        return context.pass(`${pad}while (${root.expression(loop.condition, context)}) ${root.statement(loop.body, context, depth).trimStart()}`);
    }
}
