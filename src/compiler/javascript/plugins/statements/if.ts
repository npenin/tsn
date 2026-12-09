import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { IfStatement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class IfStatementPlugin extends JavaScriptStatementPlugin<Located & IfStatement>
{
    matches(node: LocatedASTNode): node is Located & IfStatement
    {
        return 'statementKind' in node && node.statementKind === 'if';
    }

    emit(node: Located & IfStatement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const depth = context.depth;
        const pad = '    '.repeat(depth);
        const conditional = node;
        const otherwise = conditional.elseBranch ? ` else ${root.statement(conditional.elseBranch, context, depth).trimStart()}` : '';
        return context.pass(`${pad}if (${root.expression(conditional.condition, context)})\n${root.statement(conditional.thenBranch, context, depth).trimStart()}${otherwise}`);
    }
}
