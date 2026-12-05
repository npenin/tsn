import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { ForStatement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class ForStatementPlugin extends JavaScriptStatementPlugin<Located & ForStatement>
{
    matches(node: LocatedASTNode): node is Located & ForStatement
    {
        return 'statementKind' in node && node.statementKind === 'for';
    }

    emit(node: Located & ForStatement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const depth = context.depth;
        const pad = '    '.repeat(depth);
        const loop = node;
        if (loop.loopType === 'traditional')
        {
            const initializer = loop.initializer ? root.statement(loop.initializer, context).trim().replace(/;$/, '') : '';
            const condition = loop.condition ? root.expression(loop.condition, context) : '';
            const increment = loop.increment ? root.expression(loop.increment, context) : '';
            return context.pass(`${pad}for (${initializer}; ${condition}; ${increment}) ${root.statement(loop.body, context, depth).trimStart()}`);
        }
        const variable = typeof loop.variable === 'string' ? loop.variable : root.expression(loop.variable, context);
        if (loop.loopType === 'for-in')
            return context.pass(`${pad}for (${!loop.mutable ? 'const' : 'let'} ${variable} in ${root.expression(loop.object, context)}) ${root.statement(loop.body, context, depth).trimStart()}`);
        return context.pass(`${pad}for (${!loop.mutable ? 'const' : 'let'} ${variable} of ${root.expression(loop.iterable, context)}) ${root.statement(loop.body, context, depth).trimStart()}`);
    }
}
