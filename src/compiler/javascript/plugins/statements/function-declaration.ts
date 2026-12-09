import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import { parameters, block } from '../../syntax.js';
import type { FunctionDeclaration, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class FunctionDeclarationStatementPlugin extends JavaScriptStatementPlugin<Located & Statement>
{
    matches(node: LocatedASTNode): node is Located & Statement
    {
        return ('type' in node && node.type === 'function-declaration' && !('statementKind' in node))
            || ('statementKind' in node && node.statementKind === 'function-declaration');
    }

    emit(node: Located & Statement, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const pad = '    '.repeat(context.depth);
        if ('statementKind' in node)
            return context.pass('');
        const fn = node as unknown as FunctionDeclaration<unknown>;
        const generator = fn.isGenerator ? '*' : '';
        return context.pass(`${pad}${fn.isAsync ? 'async ' : ''}function${generator} ${fn.name}(${parameters(fn.parameters, root, context)}) ${block(fn.body, root, context)}`);
    }
}
