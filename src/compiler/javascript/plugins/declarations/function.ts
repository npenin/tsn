import { JavaScriptDeclarationPlugin } from '../../emit-plugin.js';
import { printedTypeName, typeParameters, declarationParameters } from '../../type-printer.js';
import type { FunctionDeclaration, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class JavaScriptFunctionDeclarationPlugin extends JavaScriptDeclarationPlugin<Located & Statement>
{
    matches(node: LocatedASTNode): node is Located & Statement
    {
        return 'type' in node && node.type === 'function-declaration' && !('statementKind' in node);
    }

    emit(node: Located & Statement, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const fn = node as unknown as FunctionDeclaration<unknown>;
        return context.pass(`export declare function ${fn.name}${typeParameters(fn.generic)}(${declarationParameters(fn.parameters)}): ${printedTypeName(fn.returnType)};`);
    }
}
