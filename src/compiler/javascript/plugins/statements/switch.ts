import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { SwitchStatement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class SwitchStatementPlugin extends JavaScriptStatementPlugin<Located & SwitchStatement>
{
    matches(node: LocatedASTNode): node is Located & SwitchStatement
    {
        return 'statementKind' in node && node.statementKind === 'switch';
    }

    emit(node: Located & SwitchStatement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const depth = context.depth;
        const pad = '    '.repeat(depth);
        const selection = node;
        const branches = selection.cases.map(item =>
        {
            const body = item.body.map(child => root.statement(child, context, depth + 2)).filter(Boolean).join('\n');
            return `${pad}    case ${root.expression(item.pattern, context)}:\n${body}${item.arrow ? `${body ? '\n' : ''}${pad}        break;` : ''}`;
        });
        if (selection.defaultCase)
        {
            const body = selection.defaultCase.map(child => root.statement(child, context, depth + 2)).filter(Boolean).join('\n');
            branches.push(`${pad}    default:\n${body}`);
        }
        return context.pass(`${pad}switch (${root.expression(selection.expression, context)}) {\n${branches.join('\n')}\n${pad}}`);
    }
}
