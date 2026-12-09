import { JavaScriptDeclarationPlugin } from '../../emit-plugin.js';
import { sourceMapEntryAt, sourceMapEntriesForText } from '../../source-map.js';
import { writeDeclarationImport } from '../../modules.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { ImportDeclaration } from '../../../plugins/statements/import-declaration.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';
import type { SourceMapEntry } from '../../source-map.js';

function importMapEntries(statement: Statement, text: string, generatedLine: number, sourceText: string | undefined): SourceMapEntry[]
{
    const sourceStart = statement.loc?.start;
    const source = sourceStart?.source ?? statement.loc?.source;
    if (!sourceText || !source || sourceStart?.offset === undefined)
        return [];

    const lines = text.split('\n');
    const entries: SourceMapEntry[] = [];
    const add = (outputLine: number, outputColumn: number, sourceOffset: number) =>
    {
        entries.push(sourceMapEntryAt(sourceText, outputLine, outputColumn, source, sourceOffset));
    };

    const importLine = lines[0]!;
    const importStart = sourceText.indexOf('import', sourceStart.offset);
    const importType = importLine.includes('import type ');
    if (importStart >= 0)
    {
        if (importType)
        {
            const typeStart = sourceText.indexOf('type', importStart + 'import'.length);
            if (typeStart >= 0)
                add(generatedLine, importLine.indexOf('type'), typeStart);
        }
        const sourceOpenBrace = sourceText.indexOf('{', importStart);
        const generatedOpenBrace = importLine.indexOf('{');
        const sourceCloseBrace = sourceText.indexOf('}', sourceOpenBrace + 1);
        const generatedCloseBrace = importLine.indexOf('}', generatedOpenBrace + 1);
        if (sourceOpenBrace >= 0 && generatedOpenBrace >= 0)
            add(generatedLine, generatedOpenBrace, sourceOpenBrace);
        if (sourceCloseBrace >= 0 && generatedCloseBrace >= 0)
            add(generatedLine, generatedCloseBrace + 1, sourceCloseBrace + 1);
    }

    return entries;
}

/** an import the declarations refer to */
export class ImportDeclarationPlugin extends JavaScriptDeclarationPlugin<Located & ImportDeclaration>
{
    matches(node: LocatedASTNode): node is Located & ImportDeclaration
    {
        return 'statementKind' in node && node.statementKind === 'import-declaration';
    }

    emit(node: Located & ImportDeclaration, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        return context.pass(context.hasExports ? writeDeclarationImport(node, context.sourceText, context.declarationText) : '');
    }

    declaresWithoutExport(): boolean
    {
        return true;
    }

    sourceMappings(statement: Statement, _node: Statement, text: string, line: number, context: JavaScriptContext): SourceMapEntry[] | undefined
    {
        return [
            ...(sourceMapEntriesForText(statement, text, line, context.sourceText, context.tokens) ?? []),
            ...importMapEntries(statement, text, line, context.sourceText),
        ];
    }

    commentSource(statement: Statement): string | undefined
    {
        return statement.loc?.start.source ?? statement.loc?.source;
    }
}
