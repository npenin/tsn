import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

/** types only: nothing in the code */
export class TypeAliasDeclarationStatementPlugin extends JavaScriptStatementPlugin<Located & Statement>
{
    matches(node: LocatedASTNode): node is Located & Statement
    {
        return 'statementKind' in node && node.statementKind === 'type-alias-declaration';
    }

    emit(node: Located & Statement, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        return context.pass('');
    }
}
