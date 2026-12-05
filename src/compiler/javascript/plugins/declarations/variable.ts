import { JavaScriptDeclarationPlugin } from '../../emit-plugin.js';
import { typeName } from '../../type-printer.js';
import type { VariableDeclaration } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class VariableDeclarationPlugin extends JavaScriptDeclarationPlugin<Located & VariableDeclaration<unknown>>
{
    matches(node: LocatedASTNode): node is Located & VariableDeclaration<unknown>
    {
        return 'statementKind' in node && node.statementKind === 'variable-declaration';
    }

    emit(node: Located & VariableDeclaration<unknown>, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const declaration = node;
        if (typeof declaration.name !== 'string')
            return context.pass('');
        return context.pass(`export declare ${declaration.mutable ? 'let' : 'const'} ${declaration.name}: ${typeName(declaration.declaredType)};`);
    }
}
