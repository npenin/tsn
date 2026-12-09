import { JavaScriptDeclarationPlugin } from '../../emit-plugin.js';
import { sourceMapEntryAt, sourceMapEntriesForText } from '../../source-map.js';
import { leadingComments, indentComment } from '../../comments.js';
import { declarationMemberName } from '../../syntax.js';
import { printedTypeName, typeParameters, declarationTypeName, declarationParameters } from '../../type-printer.js';
import type { InterfaceDeclaration, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';
import type { SourceMapEntry, SourceCommentToken } from '../../source-map.js';

function typeLocationEndOffsets(type: unknown, seen = new Set<object>()): number[]
{
    if (!type || typeof type !== 'object' || seen.has(type))
        return [];
    seen.add(type);

    const value = type as {
        kind?: string;
        loc?: { end?: { offset?: number } };
        typeArgs?: unknown[];
        members?: unknown[];
        elements?: { type?: unknown }[];
        parameters?: { type?: unknown }[];
        returnType?: unknown;
        base?: unknown;
    };
    const offsets = value.loc?.end?.offset === undefined ? [] : [value.loc.end.offset];
    if (value.kind === 'typeRef')
    {
        for (const typeArgument of value.typeArgs ?? [])
            offsets.push(...typeLocationEndOffsets(typeArgument, seen));
        if (value.base && typeof value.base === 'object' && 'kind' in value.base)
            offsets.push(...typeLocationEndOffsets(value.base, seen));
    }
    else if (value.kind === 'union' || value.kind === 'intersection')
    {
        for (const member of value.members ?? [])
            offsets.push(...typeLocationEndOffsets(member, seen));
    }
    else if (value.kind === 'tuple')
    {
        for (const element of value.elements ?? [])
            offsets.push(...typeLocationEndOffsets(element.type, seen));
    }
    else if (value.kind === 'function')
    {
        for (const parameter of value.parameters ?? [])
            offsets.push(...typeLocationEndOffsets(parameter.type, seen));
        offsets.push(...typeLocationEndOffsets(value.returnType, seen));
    }
    return offsets;
}

function interfaceMapEntries(statement: Statement, declaration: InterfaceDeclaration<unknown>, text: string, generatedLine: number, sourceText: string | undefined, commentTokens: readonly SourceCommentToken[]): SourceMapEntry[]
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

    const iface = declaration;
    const header = lines[0]!;
    const sourceNameStart = sourceText.indexOf(iface.name, sourceStart.offset);
    const generatedNameStart = header.indexOf(iface.name);
    if (sourceNameStart >= 0 && generatedNameStart >= 0)
    {
        add(generatedLine, generatedNameStart, sourceNameStart);
        add(generatedLine, generatedNameStart + iface.name.length, sourceNameStart + iface.name.length);
        let sourceCursor = sourceNameStart + iface.name.length;
        let generatedCursor = generatedNameStart + iface.name.length;
        for (const parameter of iface.types ?? [])
        {
            if (typeof parameter.name !== 'string')
                continue;
            const name = declarationTypeName(parameter.name);
            const sourceParameterStart = sourceText.indexOf(name, sourceCursor);
            const generatedParameterStart = header.indexOf(name, generatedCursor);
            if (sourceParameterStart >= 0 && generatedParameterStart >= 0)
            {
                add(generatedLine, generatedParameterStart, sourceParameterStart);
                add(generatedLine, generatedParameterStart + name.length, sourceParameterStart + name.length);
                sourceCursor = sourceParameterStart + name.length;
                generatedCursor = generatedParameterStart + name.length;
            }
        }
    }

    let lineIndex = 1;
    const members = [
        ...iface.properties.map(property => ({ name: property.name, optional: property.optional, loc: property.loc })),
        ...iface.methods.map(method => ({ name: method.name, optional: false, loc: method.loc })),
    ].sort((left, right) => (left.loc?.start.offset ?? 0) - (right.loc?.start.offset ?? 0));
    for (const member of members)
    {
        while (lineIndex < lines.length - 1 && !lines[lineIndex]!.trimStart().startsWith(member.name))
            lineIndex++;
        const line = lines[lineIndex];
        if (line === undefined)
            break;
        const generatedNameStart = line.indexOf(member.name);
        const sourceMemberStart = member.loc?.start.offset;
        if (generatedNameStart >= 0 && sourceMemberStart !== undefined)
        {
            add(generatedLine + lineIndex, generatedNameStart, sourceMemberStart);
            add(generatedLine + lineIndex, generatedNameStart + member.name.length, sourceMemberStart + member.name.length);
            if (member.optional)
                add(generatedLine + lineIndex, generatedNameStart + member.name.length + 1, sourceMemberStart + member.name.length + 1);
            const property = iface.properties.find(item => item.name === member.name && item.loc?.start.offset === sourceMemberStart);
            if (property)
                for (const typeEnd of typeLocationEndOffsets(property.type))
                {
                    const generatedTypeEnd = generatedNameStart + (typeEnd - sourceMemberStart);
                    if (generatedTypeEnd >= generatedNameStart && generatedTypeEnd <= line.length)
                        add(generatedLine + lineIndex, generatedTypeEnd, typeEnd);
                }
            const lineEnd = sourceText.indexOf('\n', sourceMemberStart);
            let sourceMemberEnd = lineEnd < 0 ? sourceText.length : lineEnd;
            while (sourceMemberEnd > sourceMemberStart && /[ \t\r]/.test(sourceText[sourceMemberEnd - 1]!))
                sourceMemberEnd--;
            const hasSourceSemicolon = sourceText[sourceMemberEnd - 1] === ';';
            if (sourceMemberEnd !== undefined)
            {
                add(generatedLine + lineIndex, line.length - (hasSourceSemicolon ? 0 : 1), sourceMemberEnd);
                if (!hasSourceSemicolon)
                    add(generatedLine + lineIndex, line.length, sourceMemberEnd);
            }
        }
        lineIndex++;
    }
    const closingOffset = statement.loc?.end?.offset;
    if (closingOffset !== undefined)
        add(generatedLine + lines.length - 1, lines.at(-1)!.length, closingOffset);

    return entries;
}

export class InterfaceDeclarationPlugin extends JavaScriptDeclarationPlugin<Located & InterfaceDeclaration<unknown>>
{
    matches(node: LocatedASTNode): node is Located & InterfaceDeclaration<unknown>
    {
        return 'statementKind' in node && node.statementKind === 'interface-declaration';
    }

    emit(node: Located & InterfaceDeclaration<unknown>, context: JavaScriptContext, _root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const { sourceText, tokens: commentTokens } = context;
        const declaration = node;
        const members = [
            ...declaration.properties.map(property => ({
                loc: property.loc,
                text: `${property.readonly ? 'readonly ' : ''}${declarationMemberName(property.name)}${property.optional ? '?' : ''}: ${printedTypeName(property.type)};`,
            })),
            ...declaration.methods.map(method => ({
                loc: method.loc,
                text: `${declarationMemberName(method.name)}${typeParameters(method.generic)}(${declarationParameters(method.parameters)}): ${printedTypeName(method.returnType)};`,
            })),
        ].sort((left, right) => (left.loc?.start.offset ?? 0) - (right.loc?.start.offset ?? 0));
        const lines: string[] = [];
        let previousEnd = declaration.loc?.start.offset ?? 0;
        for (const member of members)
        {
            const start = member.loc?.start.offset ?? previousEnd;
            for (const comment of leadingComments(sourceText, commentTokens, previousEnd, start, undefined, false))
                lines.push(...indentComment(comment, '    '));
            lines.push(`    ${member.text}`);
            previousEnd = member.loc?.end.offset ?? start;
        }
        return context.pass(`export interface ${declaration.name}${typeParameters(declaration.types)}${declaration.extends.length ? ` extends ${declaration.extends.map(printedTypeName).join(', ')}` : ''} {\n${lines.join('\n')}\n}`);
    }

    sourceMappings(statement: Statement, node: Statement, text: string, line: number, context: JavaScriptContext): SourceMapEntry[] | undefined
    {
        return [
            ...(sourceMapEntriesForText(statement, text, line, context.sourceText, context.tokens) ?? []),
            ...interfaceMapEntries(statement, node as unknown as InterfaceDeclaration<unknown>, text, line, context.sourceText, context.tokens),
        ];
    }
}
