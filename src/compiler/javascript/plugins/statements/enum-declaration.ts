import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import { sourceMapEntryAt, sourceMapCommentEntries } from '../../source-map.js';
import { commentsBetween } from '../../comments.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { EnumDeclaration } from '../../../plugins/statements/enum-declaration.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';
import type { SourceMapEntry, SourceCommentToken } from '../../source-map.js';

function enumSourceMapEntries(statement: Statement, declaration: EnumDeclaration, text: string, generatedLine: number, sourceText: string | undefined, commentTokens: readonly SourceCommentToken[]): SourceMapEntry[]
{
    const start = statement.loc?.start;
    const end = declaration.loc?.end;
    if (!sourceText || !start?.source || start.offset === undefined || !end || end.offset === undefined)
        return [];

    const source = start.source ?? declaration.loc?.start.source;
    if (!source)
        return [];
    const nameStart = sourceText.indexOf(declaration.name, declaration.loc?.start.offset ?? start.offset);
    if (nameStart < 0)
        return [];
    const nameEnd = nameStart + declaration.name.length;
    const enumEnd = end.offset;
    const entries: SourceMapEntry[] = [];
    const add = (line: number, column: number, offset: number) =>
    {
        entries.push(sourceMapEntryAt(sourceText, line, column, source, offset));
    };
    const lines = text.split('\n');
    const declarationLine = lines[0]!;
    const functionLine = lines[1]!;
    const closingLine = lines.at(-1)!;

    add(generatedLine, 0, start.offset);
    add(generatedLine, 6, start.offset + 6);
    add(generatedLine, 7, start.offset);
    add(generatedLine, declarationLine.indexOf(declaration.name), nameStart);
    add(generatedLine, declarationLine.length - 1, enumEnd);
    add(generatedLine + 1, 0, start.offset);
    add(generatedLine + 1, functionLine.indexOf(declaration.name), nameStart);
    add(generatedLine + 1, functionLine.indexOf(declaration.name) + declaration.name.length, nameEnd);

    let outputLine = generatedLine + 2;
    let previousEnd = declaration.loc?.start.offset ?? start.offset;
    for (const member of declaration.members)
    {
        const memberComments = commentsBetween(sourceText, commentTokens, previousEnd, member.loc.start.offset);
        entries.push(...sourceMapCommentEntries(memberComments, sourceText, commentTokens, previousEnd, outputLine, 4, source));
        outputLine += memberComments.reduce((count, comment) => count + comment.split('\n').length, 0);

        const memberLine = lines[outputLine - generatedLine]!;
        add(outputLine, 4, member.loc.start.offset);
        add(outputLine, memberLine.length - 1, member.loc.end.offset);
        add(outputLine, memberLine.length, member.loc.end.offset);
        outputLine++;
        previousEnd = member.loc.end.offset;
    }

    const closingOffset = enumEnd - 1;
    const firstCallName = closingLine.indexOf(declaration.name);
    const secondCallName = closingLine.indexOf(declaration.name, firstCallName + declaration.name.length);
    add(generatedLine + lines.length - 1, 0, closingOffset);
    add(generatedLine + lines.length - 1, 1, enumEnd);
    add(generatedLine + lines.length - 1, firstCallName, nameStart);
    add(generatedLine + lines.length - 1, firstCallName + declaration.name.length, nameEnd);
    add(generatedLine + lines.length - 1, secondCallName, nameStart);
    add(generatedLine + lines.length - 1, secondCallName + declaration.name.length, nameEnd);
    add(generatedLine + lines.length - 1, closingLine.length, enumEnd);

    return entries;
}

export class EnumDeclarationStatementPlugin extends JavaScriptStatementPlugin<Located & EnumDeclaration>
{
    matches(node: LocatedASTNode): node is Located & EnumDeclaration
    {
        return 'statementKind' in node && node.statementKind === 'enum-declaration';
    }

    emit(node: Located & EnumDeclaration, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const { sourceText, tokens: commentTokens } = context;
        const depth = context.depth;
        const pad = '    '.repeat(depth);
        const name = node.name;
        const entries: string[] = [];
        let previousEnd = node.loc?.start.offset ?? 0;
        for (const member of node.members)
        {
            const memberStart = member.loc.start.offset;
            for (const comment of commentsBetween(sourceText, commentTokens, previousEnd, memberStart))
                entries.push(`${pad}    ${comment}`);
            const emitted = typeof member.value === 'number'
                ? `${name}[${name}[${JSON.stringify(member.name)}] = ${member.value}] = ${JSON.stringify(member.name)};`
                : `${name}[${JSON.stringify(member.name)}] = ${JSON.stringify(member.value)};`;
            entries.push(`${pad}    ${emitted}`);
            previousEnd = member.loc.end.offset;
        }
        const sourceEnd = node.loc?.end.offset;
        const hasTrailingSemicolon = sourceText !== undefined && sourceEnd !== undefined
            && (sourceText.slice(0, sourceEnd).trimEnd().endsWith(';') || sourceText.slice(sourceEnd).trimStart().startsWith(';'));
        return context.pass(`${pad}var ${name};\n${pad}(function (${name}) {\n${entries.join('\n')}\n${pad}})(${name} || (${name} = {}));${hasTrailingSemicolon ? '\n;' : ''}`);
    }

    exportedSourceMappings(statement: Statement, node: Statement, exportedText: string, line: number, context: JavaScriptContext): SourceMapEntry[] | undefined
    {
        return enumSourceMapEntries(statement, node as unknown as EnumDeclaration, exportedText, line, context.sourceText, context.tokens);
    }
}
