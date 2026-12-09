import { JavaScriptDeclarationPlugin } from '../../emit-plugin.js';
import { printedTypeName, typeParameters } from '../../type-printer.js';
import type { TypeAliasDeclaration } from '../../../plugins/ecmascript/type-alias-declaration.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class JavaScriptTypeAliasDeclarationPlugin extends JavaScriptDeclarationPlugin<Located & TypeAliasDeclaration<unknown>>
{
    matches(node: LocatedASTNode): node is Located & TypeAliasDeclaration<unknown>
    {
        return 'statementKind' in node && node.statementKind === 'type-alias-declaration';
    }

    emit(node: Located & TypeAliasDeclaration<unknown>, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const declaration = node;
        const name = (declaration.source as { name?: string }).name ?? 'Unknown';
        const generic = (declaration.source as { typeParams?: { name: string }[] }).typeParams;
        return context.pass(`export type ${name}${typeParameters(generic)} = ${printedTypeName(declaration.type)};`);
    }
}
