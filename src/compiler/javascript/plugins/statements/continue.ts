import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class JavaScriptContinueStatementPlugin extends JavaScriptStatementPlugin<Located & Statement>
{
    matches(node: LocatedASTNode): node is Located & Statement
    {
        return 'statementKind' in node && node.statementKind === 'continue';
    }

    emit(node: Located & Statement, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const pad = '    '.repeat(context.depth);
        return context.pass(`${pad}continue;`);
    }
}
