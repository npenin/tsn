import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { VariableDeclaration } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class VariableDeclarationStatementPlugin extends JavaScriptStatementPlugin<Located & VariableDeclaration<unknown>>
{
    matches(node: LocatedASTNode): node is Located & VariableDeclaration<unknown>
    {
        return 'statementKind' in node && node.statementKind === 'variable-declaration';
    }

    emit(node: Located & VariableDeclaration<unknown>, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const pad = '    '.repeat(context.depth);
        const declaration = node;
        const name = typeof declaration.name === 'string' ? declaration.name : root.expression(declaration.name, context);
        return context.pass(`${pad}${!declaration.mutable ? 'const' : 'let'} ${name}${declaration.initializer ? ` = ${root.expression(declaration.initializer, context, true)}` : ''};`);
    }
}
