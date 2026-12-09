import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { ExpressionStatement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class JavaScriptExpressionStatementPlugin extends JavaScriptStatementPlugin<Located & ExpressionStatement>
{
    matches(node: LocatedASTNode): node is Located & ExpressionStatement
    {
        return 'statementKind' in node && node.statementKind === 'expression';
    }

    emit(node: Located & ExpressionStatement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const pad = '    '.repeat(context.depth);
        return context.pass(`${pad}${root.expression(node.expression, context, true)};`);
    }
}
