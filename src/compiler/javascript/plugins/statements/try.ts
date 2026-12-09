import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import { block } from '../../syntax.js';
import type { TryStatement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class JavaScriptTryStatementPlugin extends JavaScriptStatementPlugin<Located & TryStatement>
{
    matches(node: LocatedASTNode): node is Located & TryStatement
    {
        return 'statementKind' in node && node.statementKind === 'try';
    }

    emit(node: Located & TryStatement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const depth = context.depth;
        const pad = '    '.repeat(depth);
        const attempt = node;
        const catchClause = attempt.catchBody
            ? ` catch${attempt.catchVariable ? ` (${attempt.catchVariable})` : ''} ${block(attempt.catchBody, root, context, [], depth)}`
            : '';
        const finallyClause = attempt.finallyBody ? ` finally ${block(attempt.finallyBody, root, context, [], depth)}` : '';
        return context.pass(`${pad}try ${block(attempt.body, root, context, [], depth)}${catchClause}${finallyClause}`);
    }
}
