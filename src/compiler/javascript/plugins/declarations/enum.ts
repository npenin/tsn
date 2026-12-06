import { JavaScriptDeclarationPlugin } from '../../emit-plugin.js';
import { sourceMapEntryAt, sourceMapCommentEntries, sourceMapEntriesForText } from '../../source-map.js';
import { leadingComments } from '../../comments.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { EnumDeclaration } from '../../../plugins/statements/enum-declaration.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';
import type { SourceMapEntry, SourceCommentToken } from '../../source-map.js';

function enumMapEntries(statement: Statement, declaration: EnumDeclaration, text: string, generatedLine: number, sourceText: string | undefined, commentTokens: readonly SourceCommentToken[]): SourceMapEntry[]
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

    const header = lines[0]!;
    const sourceNameStart = sourceText.indexOf(declaration.name, sourceStart.offset);
    const generatedNameStart = header.indexOf(declaration.name);
    if (sourceNameStart >= 0 && generatedNameStart >= 0)
    {
        add(generatedLine, generatedNameStart, sourceNameStart);
        add(generatedLine, generatedNameStart + declaration.name.length, sourceNameStart + declaration.name.length);
    }

    let lineIndex = 1;
    let previousEnd = declaration.loc?.start.offset ?? sourceStart.offset;
    for (const member of declaration.members)
    {
        // the comments the declaration keeps: only these take lines of the output
        const comments = leadingComments(sourceText, commentTokens, previousEnd, member.loc.start.offset, undefined, false);
        entries.push(...sourceMapCommentEntries(comments, sourceText, commentTokens, previousEnd, generatedLine + lineIndex, 4, source));
        lineIndex += comments.reduce((count, comment) => count + comment.split('\n').length, 0);
        while (lineIndex < lines.length - 1 && !lines[lineIndex]!.trimStart().startsWith(member.name))
            lineIndex++;
        const line = lines[lineIndex];
        if (line === undefined)
            break;
        const generatedName = line.indexOf(member.name);
        if (generatedName >= 0)
        {
            add(generatedLine + lineIndex, generatedName, member.loc.start.offset);
            add(generatedLine + lineIndex, generatedName + member.name.length, member.loc.start.offset + member.name.length);
            const generatedValueEnd = line.endsWith(',') ? line.length - 1 : line.length;
            add(generatedLine + lineIndex, generatedValueEnd, member.loc.end.offset);
        }
        previousEnd = member.loc.end.offset;
        lineIndex++;
    }
    const closingOffset = statement.loc?.end?.offset;
    if (closingOffset !== undefined)
        add(generatedLine + lines.length - 1, lines.at(-1)!.length, closingOffset);

    return entries;
}

export class EnumDeclarationPlugin extends JavaScriptDeclarationPlugin<Located & EnumDeclaration>
{
    matches(node: LocatedASTNode): node is Located & EnumDeclaration
    {
        return 'statementKind' in node && node.statementKind === 'enum-declaration';
    }

    emit(node: Located & EnumDeclaration, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const { sourceText, tokens: commentTokens } = context;
        const declaration = node;
        const members: string[] = [];
        let previousEnd = declaration.loc?.start.offset ?? 0;
        for (const member of declaration.members)
        {
            const comments = leadingComments(sourceText, commentTokens, previousEnd, member.loc.start.offset, undefined, false)
                .flatMap(comment => comment.split('\n').map(line => `    ${line}`));
            members.push([...comments, `    ${member.name} = ${typeof member.value === 'string' ? JSON.stringify(member.value) : member.value}`].join('\n'));
            previousEnd = member.loc.end.offset;
        }
        return context.pass(`export declare enum ${declaration.name} {\n${members.join(',\n')}\n}`);
    }

    sourceMappings(statement: Statement, node: Statement, text: string, line: number, context: JavaScriptContext): SourceMapEntry[] | undefined
    {
        const declaration = node as unknown as EnumDeclaration;
        const first = declaration.members[0];
        const tokens = first ? context.tokens.filter(token => token.start < first.loc.start.offset) : context.tokens;
        return [
            ...(sourceMapEntriesForText(statement, text, line, context.sourceText, tokens, new Set(['export'])) ?? []),
            ...enumMapEntries(statement, declaration, text, line, context.sourceText, context.tokens),
        ];
    }
}
