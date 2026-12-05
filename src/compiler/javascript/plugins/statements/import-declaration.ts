import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import { writeImport } from '../../modules.js';
import type { ImportDeclaration } from '../../../plugins/statements/import-declaration.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class ImportDeclarationStatementPlugin extends JavaScriptStatementPlugin<Located & ImportDeclaration>
{
    matches(node: LocatedASTNode): node is Located & ImportDeclaration
    {
        return 'statementKind' in node && node.statementKind === 'import-declaration';
    }

    emit(node: Located & ImportDeclaration, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const pad = '    '.repeat(context.depth);
        return context.pass(`${pad}${writeImport(node, false, context.sourceText)}`);
    }
}
