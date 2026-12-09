import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { ReturnStatement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class JavaScriptReturnStatementPlugin extends JavaScriptStatementPlugin<Located & ReturnStatement>
{
    matches(node: LocatedASTNode): node is Located & ReturnStatement
    {
        return 'statementKind' in node && node.statementKind === 'return';
    }

    emit(node: Located & ReturnStatement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const pad = '    '.repeat(context.depth);
        const result = node;
        return context.pass(`${pad}return${result.value ? ` ${root.expression(result.value, context, true)}` : ''};`);
    }
}
