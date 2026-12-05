import { AssignmentExpression } from '../../parser/expressions/assignment-expression.js';
import { BinaryExpression } from '../../parser/expressions/binary-expression.js';
import { CallExpression } from '../../parser/expressions/call-expression.js';
import { ConstantExpression } from '../../parser/expressions/constant-expression.js';
import { ExpressionType } from '../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../parser/expressions/expression.js';
import { InstantiateExpression } from '../../parser/expressions/instantiate-expression.js';
import { LambdaExpression, TypedLambdaExpression } from '../../parser/expressions/lambda-expression.js';
import { MemberExpression } from '../../parser/expressions/member-expression.js';
import { NewExpression } from '../../parser/expressions/new-expression.js';
import { ParameterExpression } from '../../parser/expressions/parameter-expression.js';
import { SpreadExpression } from '../../parser/expressions/spread-expression.js';
import { TaggedTemplateExpression } from '../../parser/expressions/tagged-template-expression.js';
import { TernaryExpression } from '../../parser/expressions/ternary-expression.js';
import { UnaryExpression } from '../../parser/expressions/unary-expression.js';
import { DefaultPipelineContext } from '../../pipeline/context.js';
import { PhaseHolder, type PipelineContext, type PipelineRunResult } from '../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../shared/extensions.js';
import type { CodeGenerator } from '../../shared/CodeGenerator.js';
import type { CodeGenContext } from '../../shared/CodeGenContext.js';
import type { ExtensionLoader } from '../../shared/extension-loader.js';
import { CompilationTarget, type CompilationOptions } from '../types.js';
import type {
    BlockStatement,
    DoWhileStatement,
    ForStatement,
    FunctionDeclaration,
    IfStatement,
    InterfaceDeclaration,
    ParameterDeclaration,
    Program,
    ReturnStatement,
    SwitchStatement,
    Statement,
    ExpressionStatement,
    VariableDeclaration,
    WhileStatement,
    ClassDeclaration,
    TryStatement,
} from '../../parser/statements/index.js';
import type { ImportDeclaration } from '../plugins/statements/import-declaration.js';
import type { TypeAliasDeclaration } from '../plugins/ecmascript/type-alias-declaration.js';
import type { EnumDeclaration, EnumMember } from '../plugins/statements/enum-declaration.js';
import type { ClassMethod } from '../../parser/statements/class-member-types.js';

export interface JavaScriptOutput
{
    code: string;
    declaration: string;
    sourceMap: JavaScriptSourceMap;
    declarationMap: JavaScriptSourceMap;
}

export interface JavaScriptSourceMap
{
    version: number;
    sources: string[];
    names: string[];
    mappings: string;
}

interface SourceMapEntry
{
    generatedLine: number;
    generatedColumn: number;
    source: string;
    originalLine: number;
    originalColumn: number;
}

interface SourceCommentToken
{
    start: number;
    end: number;
    type: string;
}

const sourceMapBase64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeSourceMapVlq(value: number): string
{
    let remaining = Math.abs(value) * 2 + (value < 0 ? 1 : 0);
    let encoded = '';
    do
    {
        let digit = remaining % 32;
        remaining = Math.floor(remaining / 32);
        if (remaining > 0)
            digit |= 32;
        encoded += sourceMapBase64[digit]!;
    } while (remaining > 0);
    return encoded;
}

function createSourceMap(entries: SourceMapEntry[]): JavaScriptSourceMap
{
    const uniqueEntries = Array.from(new Map(entries.map(entry =>
        [`${entry.generatedLine}:${entry.generatedColumn}:${entry.source}:${entry.originalLine}:${entry.originalColumn}`, entry])).values())
        .sort((left, right) => left.generatedLine - right.generatedLine || left.generatedColumn - right.generatedColumn);
    const sources: string[] = [];
    const sourceIndexes = new Map<string, number>();
    for (const entry of uniqueEntries)
        if (!sourceIndexes.has(entry.source))
        {
            sourceIndexes.set(entry.source, sources.length);
            sources.push(entry.source);
        }

    const lines: SourceMapEntry[][] = [];
    for (const entry of uniqueEntries)
    {
        while (lines.length <= entry.generatedLine)
            lines.push([]);
        lines[entry.generatedLine]!.push(entry);
    }

    let previousSource = 0;
    let previousOriginalLine = 0;
    let previousOriginalColumn = 0;
    const mappings = lines.map(line =>
    {
        let previousGeneratedColumn = 0;
        return line.map(entry =>
        {
            const sourceIndex = sourceIndexes.get(entry.source)!;
            const segment = encodeSourceMapVlq(entry.generatedColumn - previousGeneratedColumn)
                + encodeSourceMapVlq(sourceIndex - previousSource)
                + encodeSourceMapVlq(entry.originalLine - previousOriginalLine)
                + encodeSourceMapVlq(entry.originalColumn - previousOriginalColumn);
            previousGeneratedColumn = entry.generatedColumn;
            previousSource = sourceIndex;
            previousOriginalLine = entry.originalLine;
            previousOriginalColumn = entry.originalColumn;
            return segment;
        }).join(',');
    }).join(';');

    return { version: 3, sources, names: [], mappings };
}

function sourceMapEntry(statement: Statement, generatedLine: number): SourceMapEntry | undefined
{
    const start = statement.loc?.start;
    const source = start?.source ?? statement.loc?.source;
    if (!source || start?.line === undefined || start.column === undefined)
        return undefined;
    return {
        generatedLine,
        generatedColumn: 0,
        source,
        originalLine: start.line - 1,
        originalColumn: start.column,
    };
}

function sourceMapEntryAt(sourceText: string, generatedLine: number, generatedColumn: number, source: string, sourceOffset: number): SourceMapEntry
{
    const original = sourceText.slice(0, sourceOffset);
    const originalLine = (original.match(/\n/g) ?? []).length;
    return {
        generatedLine,
        generatedColumn,
        source,
        originalLine,
        originalColumn: sourceOffset - original.lastIndexOf('\n') - 1,
    };
}

function sourceMapCommentEntries(comments: string[], sourceText: string | undefined, tokens: readonly SourceCommentToken[], start: number, generatedLine: number, generatedColumn: number, source: string): SourceMapEntry[]
{
    if (sourceText === undefined)
        return [];
    const entries: SourceMapEntry[] = [];
    let sourceOffset = start;
    let outputLine = generatedLine;
    for (const comment of comments)
    {
        const token = tokens.find(candidate =>
            candidate.type === 'comment'
            && candidate.start >= sourceOffset
            && sourceText.slice(candidate.start, candidate.end).replace(/[ \t]+(?=\r?$)/gm, '') === comment);
        if (!token)
            continue;
        const lines = comment.split('\n');
        entries.push(sourceMapEntryAt(sourceText, outputLine, generatedColumn, source, token.start));
        entries.push(sourceMapEntryAt(sourceText, outputLine + lines.length - 1, generatedColumn + lines.at(-1)!.length, source, token.end));
        sourceOffset = token.end;
        outputLine += lines.length;
    }
    return entries;
}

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

function sourceMapEntriesForText(statement: Statement, text: string, generatedLine: number, sourceText: string | undefined, tokens: readonly SourceCommentToken[], excludedTokens: ReadonlySet<string> = new Set()): SourceMapEntry[] | undefined
{
    const start = statement.loc?.start;
    const end = statement.loc?.end;
    const source = start?.source ?? statement.loc?.source;
    if (!sourceText || !source || start?.offset === undefined || end?.offset === undefined)
        return undefined;

    const entries: SourceMapEntry[] = [];
    const add = (generatedOffset: number, sourceOffset: number) =>
    {
        const generatedBefore = text.slice(0, generatedOffset);
        const generatedLineOffset = (generatedBefore.match(/\n/g) ?? []).length;
        const generatedColumn = generatedOffset - generatedBefore.lastIndexOf('\n') - 1;
        entries.push(sourceMapEntryAt(sourceText, generatedLine + generatedLineOffset, generatedColumn, source, sourceOffset));
    };

    add(0, start.offset);
    let generatedOffset = 0;
    for (const token of [...tokens].sort((left, right) => left.start - right.start))
    {
        if (token.start < start.offset || token.end > end.offset)
            continue;
        const tokenText = sourceText.slice(token.start, token.end).replace(/[ \t]+(?=\r?$)/gm, '');
        if (excludedTokens.has(tokenText) || ['import', 'from', 'type', 'interface', 'enum', '|', ':', '?', '=', '<', '>', '{', '}', ',', '(', ')', '.'].includes(tokenText))
            continue;
        const emittedOffset = text.indexOf(tokenText, generatedOffset);
        if (!tokenText || emittedOffset < 0)
            continue;
        add(emittedOffset, token.start);
        add(emittedOffset + tokenText.length, token.end);
        generatedOffset = emittedOffset + tokenText.length;
    }
    add(text.length, end.offset);
    return entries;
}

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

function declarationStructureMapEntries(statement: Statement, declaration: Statement, text: string, generatedLine: number, sourceText: string | undefined, commentTokens: readonly SourceCommentToken[]): SourceMapEntry[]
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

    if (declaration.statementKind === 'interface-declaration')
    {
        const iface = declaration as InterfaceDeclaration<unknown>;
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
    }
    else if (declaration.statementKind === 'enum-declaration')
    {
        const enumDeclaration = declaration as EnumDeclaration;
        const header = lines[0]!;
        const sourceNameStart = sourceText.indexOf(enumDeclaration.name, sourceStart.offset);
        const generatedNameStart = header.indexOf(enumDeclaration.name);
        if (sourceNameStart >= 0 && generatedNameStart >= 0)
        {
            add(generatedLine, generatedNameStart, sourceNameStart);
            add(generatedLine, generatedNameStart + enumDeclaration.name.length, sourceNameStart + enumDeclaration.name.length);
        }

        let lineIndex = 1;
        let previousEnd = enumDeclaration.loc?.start.offset ?? sourceStart.offset;
        for (const member of enumDeclaration.members)
        {
            const comments = commentsBetween(sourceText, commentTokens, previousEnd, member.loc.start.offset);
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
    }
    else if (declaration.statementKind === 'import-declaration')
    {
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
    }

    return entries;
}

function commentsBetween(sourceText: string | undefined, tokens: readonly SourceCommentToken[], start: number, end: number, emitted?: Set<string>): string[]
{
    if (sourceText === undefined)
        return [];
    const seen = new Set<string>();
    const comments: string[] = [];
    for (const token of tokens)
    {
        const key = `${token.start}:${token.end}`;
        if (token.type !== 'comment' || token.start < start || token.end > end || seen.has(key) || emitted?.has(key))
            continue;
        seen.add(key);
        emitted?.add(key);
        comments.push(sourceText.slice(token.start, token.end).replace(/[ \t]+(?=\r?$)/gm, ''));
    }
    return comments;
}

function leadingComments(sourceText: string | undefined, tokens: readonly SourceCommentToken[], start: number, end: number, emitted?: Set<string>, includeDetached = true): string[]
{
    const comments = commentsBetween(sourceText, tokens, start, end, emitted);
    if (includeDetached || comments.length === 0)
        return comments;
    return comments.filter(comment => comment.startsWith('/**'));
}

function commentsBeforeStatement(sourceText: string | undefined, tokens: readonly SourceCommentToken[], previousEnd: number, statementStart: number, emitted: Set<string>, includeDetached = true): string[]
{
    const comments = leadingComments(sourceText, tokens, previousEnd, statementStart, emitted, includeDetached);
    if (sourceText === undefined)
        return comments;

    let boundary = statementStart;
    const adjacent: string[] = [];
    for (const token of [...tokens].sort((left, right) => right.start - left.start))
    {
        if (token.type !== 'comment' || token.end > boundary)
            continue;
        const key = `${token.start}:${token.end}`;
        if (emitted.has(key) || /\S/.test(sourceText.slice(token.end, boundary)))
            break;
        const comment = sourceText.slice(token.start, token.end).replace(/[ \t]+(?=\r?$)/gm, '');
        if (!includeDetached && !comment.startsWith('/**'))
            break;
        emitted.add(key);
        adjacent.push(comment);
        boundary = token.start;
    }
    return [...adjacent.reverse(), ...comments];
}

function indentComment(comment: string, indent: string): string[]
{
    const lines = comment.split('\n');
    lines[0] = `${indent}${lines[0]}`;
    return lines;
}

function fileLeadingComments(sourceText: string | undefined, tokens: readonly SourceCommentToken[], emitted: Set<string>): string[]
{
    if (sourceText === undefined)
        return [];
    const comments: string[] = [];
    let offset = 0;
    for (const token of [...tokens].sort((left, right) => left.start - right.start))
    {
        const key = `${token.start}:${token.end}`;
        if (token.type !== 'comment' || token.start < offset || emitted.has(key))
            continue;
        if (/\S/.test(sourceText.slice(offset, token.start)))
            break;
        emitted.add(key);
        comments.push(sourceText.slice(token.start, token.end).replace(/[ \t]+(?=\r?$)/gm, ''));
        offset = token.end;
    }
    return comments;
}

function hasExpressionType(node: unknown, type: ExpressionType | 'spread'): boolean
{
    return !!node && typeof node === 'object' && 'type' in node && node.type === type;
}

function literalPropertyName(node: unknown): string | undefined
{
    if (node && typeof node === 'object' && 'value' in node && typeof node.value === 'string')
        return node.value;
}

function propertyAccess(source: unknown, member: unknown, optional: boolean, computed = false, sourceText?: string, sourceTokens: readonly SourceCommentToken[] = []): string
{
    const isPostfixUnary = (source instanceof UnaryExpression || hasExpressionType(source, ExpressionType.UnaryExpression))
        && (source as UnaryExpression).prefix === false;
    const sourceCode = isPostfixUnary
        ? `(${expression(source, sourceText, sourceTokens)})`
        : expression(source, sourceText, sourceTokens);
    const name = literalPropertyName(member);
    if (!computed && name !== undefined)
        return isIdentifierName(name)
            ? `${sourceCode}${optional ? '?.' : '.'}${name}`
            : `${sourceCode}${optional ? '?.' : ''}[${sourceStringLiteral(name, member, sourceText, sourceTokens)}]`;
    return `${sourceCode}${optional ? '?.' : ''}[${expression(member, sourceText, sourceTokens)}]`;
}

function isIdentifierName(name: string): boolean
{
    return /^[A-Za-z_$][\w$]*$/.test(name);
}

function isArrowFunction(node: unknown): boolean
{
    return !!node && typeof node === 'object'
        && (('type' in node && node.type === 'function-declaration' && 'isArrow' in node && node.isArrow === true)
            || node instanceof TypedLambdaExpression
            || hasExpressionType(node, ExpressionType.LambdaExpression));
}

function classMemberName(name: string): string
{
    return name.startsWith('#') || isIdentifierName(name) ? name : `[${JSON.stringify(name)}]`;
}

function declarationMemberName(name: string): string
{
    return isIdentifierName(name) ? name : JSON.stringify(name);
}

class JavaScriptContext extends DefaultPipelineContext<'emit'> implements CodeGenContext<null, unknown>
{
    readonly target = CompilationTarget.JavaScript;
    currentBlock = null;

    constructor(readonly options: CompilationOptions<unknown>, executedPhases: PipelineContext<any>['executedPhases'])
    {
        super('emit', executedPhases);
    }
}

function sourceStringLiteral(value: string, node: unknown, sourceText?: string, sourceTokens: readonly SourceCommentToken[] = []): string
{
    if (sourceText && node && typeof node === 'object' && 'loc' in node)
    {
        const loc = node.loc as { start?: { offset?: number }; end?: { offset?: number } } | undefined;
        const start = loc?.start?.offset;
        const end = loc?.end?.offset;
        if (start !== undefined && end !== undefined)
        {
            const token = sourceTokens.find(item => item.type === 'string'
                && (item.start === start || item.start + 1 === start)
                && item.end === end);
            for (const raw of token ? [sourceText.slice(token.start, token.end)] : [])
            {
                const quote = raw[0];
                if ((quote === '\'' || quote === '"')
                    && raw.at(-1) === quote
                    && !raw.slice(1, -1).includes('\\')
                    && raw.slice(1, -1) === value)
                    return raw;
            }
        }
    }
    return JSON.stringify(value);
}

function expression(node: unknown, sourceText?: string, sourceTokens: readonly SourceCommentToken[] = [], root = false): string
{
    if (node instanceof ConstantExpression || hasExpressionType(node, ExpressionType.ConstantExpression))
    {
        const constant = node as ConstantExpression<unknown> & { isNull?: boolean };
        if (constant.isNull)
            return 'null';

        switch (typeof constant.value)
        {
            case 'string':
                return sourceStringLiteral(constant.value, constant, sourceText, sourceTokens);
            case 'number':
                return constant.value.toString((constant as unknown as { radix: number }).radix)
            default:
                return String(constant.value);
        }
    }
    if (node instanceof ParameterExpression || hasExpressionType(node, ExpressionType.ParameterExpression))
        return (node as ParameterExpression<unknown>).name;
    if (node instanceof AssignmentExpression || hasExpressionType(node, ExpressionType.AssignmentExpression))
    {
        const assignment = node as AssignmentExpression;
        return `${expression(assignment.left, sourceText, sourceTokens)} = ${expression(assignment.right, sourceText, sourceTokens)}`;
    }
    if (node instanceof BinaryExpression
        || hasExpressionType(node, ExpressionType.BinaryExpression))
    {
        const binary = node as BinaryExpression;
        if (binary.operator === 'as' || binary.operator === 'satisfies')
            return expression(binary.left, sourceText, sourceTokens);
        if (binary.operator === '??')
        {
            const operand = (child: unknown) =>
            {
                const text = expression(child, sourceText, sourceTokens);
                return (child instanceof AssignmentExpression || hasExpressionType(child, ExpressionType.AssignmentExpression))
                    && !(text.startsWith('(') && text.endsWith(')'))
                    ? `(${text})`
                    : text;
            };
            const result = `${operand(binary.left)} ?? ${operand(binary.right)}`;
            return root ? result : `(${result})`;
        }
        const operand = (child: unknown) =>
        {
            const text = expression(child, sourceText, sourceTokens);
            return (child instanceof AssignmentExpression || hasExpressionType(child, ExpressionType.AssignmentExpression))
                && !(text.startsWith('(') && text.endsWith(')'))
                ? `(${text})`
                : text;
        };
        const result = `${operand(binary.left)} ${binary.operator} ${operand(binary.right)}`;
        return root ? result : `(${result})`;
    }
    if (node instanceof TernaryExpression || hasExpressionType(node, ExpressionType.TernaryExpression))
    {
        const ternary = node as TernaryExpression;
        const result = `${expression(ternary.first, sourceText, sourceTokens)} ? ${expression(ternary.second, sourceText, sourceTokens)} : ${expression(ternary.third, sourceText, sourceTokens)}`;
        return root ? result : `(${result})`;
    }
    if (node instanceof UnaryExpression || hasExpressionType(node, ExpressionType.UnaryExpression))
    {
        const unary = node as UnaryExpression;
        const operator = String(unary.operator);
        return unary.prefix !== false
            ? `${operator}${/^[A-Za-z_$]/.test(operator) ? ' ' : ''}${expression(unary.operand, sourceText, sourceTokens)}`
            : `${expression(unary.operand, sourceText, sourceTokens)}${operator}`;
    }
    if (node instanceof MemberExpression || hasExpressionType(node, ExpressionType.MemberExpression))
    {
        const memberExpression = node as MemberExpression;
        const memberValue = memberExpression.member && typeof memberExpression.member === 'object' && 'value' in memberExpression.member
            ? memberExpression.member.value
            : undefined;
        const computed = memberExpression.computed || typeof memberValue !== 'string';
        if (memberExpression.source && computed)
            return propertyAccess(memberExpression.source, memberExpression.member, memberExpression.optional, true, sourceText, sourceTokens);
        return memberExpression.source
            ? propertyAccess(memberExpression.source, memberExpression.member, memberExpression.optional, false, sourceText, sourceTokens)
            : literalPropertyName(memberExpression.member) ?? expression(memberExpression.member, sourceText, sourceTokens);
    }
    if (node instanceof CallExpression || hasExpressionType(node, ExpressionType.CallExpression))
    {
        const call = node as { source?: unknown; method: unknown; optional: boolean; optionalCallee?: boolean; arguments: unknown[] };
        const dynamicImport = !call.source
            && (call.method instanceof ConstantExpression || hasExpressionType(call.method, ExpressionType.ConstantExpression))
            && (call.method as ConstantExpression<unknown>).value === 'import';
        const callee = dynamicImport
            ? 'import'
            : call.source
                ? propertyAccess(call.source, call.method, call.optional && !call.optionalCallee, false, sourceText, sourceTokens)
                : expression(call.method, sourceText, sourceTokens);
        const callable = !call.source && isArrowFunction(call.method) ? `(${callee})` : callee;
        const optionalCall = call.optionalCallee || (!call.source && call.optional);
        return `${callable}${optionalCall ? '?.' : ''}(${call.arguments.map(argument => expression(argument, sourceText, sourceTokens)).join(', ')})`;
    }
    if (node instanceof InstantiateExpression || hasExpressionType(node, ExpressionType.Instantiate))
    {
        const call = (node as InstantiateExpression).callExpression;
        const callee = call.source
            ? propertyAccess(call.source, call.method, false, false, sourceText, sourceTokens)
            : expression(call.method, sourceText, sourceTokens);
        return `new ${callee}(${call.arguments.map(argument => expression(argument, sourceText, sourceTokens)).join(', ')})`;
    }
    if (node instanceof NewExpression || hasExpressionType(node, ExpressionType.NewExpression))
    {
        const literal = node as NewExpression<unknown>;
        if (literal.newType === '[')
            return `[${literal.init.map(item => expression(item.source, sourceText, sourceTokens)).join(', ')}]`;
        return `{${literal.init.map(item =>
        {
            if (item.source instanceof SpreadExpression || hasExpressionType(item.source, 'spread'))
                return expression(item.source, sourceText, sourceTokens);
            const parameterName = item.member instanceof ParameterExpression || hasExpressionType(item.member, ExpressionType.ParameterExpression)
                ? (item.member as ParameterExpression<unknown>).name
                : undefined;
            const key = parameterName !== undefined
                ? isIdentifierName(parameterName) ? parameterName : JSON.stringify(parameterName)
                : item.member && typeof item.member === 'object' && 'value' in item.member && typeof item.member.value === 'string'
                    ? sourceStringLiteral(item.member.value, item.member, sourceText, sourceTokens)
                    : `[${expression(item.member, sourceText, sourceTokens)}]`;
            return `${key}: ${expression(item.source, sourceText, sourceTokens)}`;
        }).join(', ')}}`;
    }
    if (node instanceof SpreadExpression || hasExpressionType(node, 'spread'))
        return `...${expression((node as SpreadExpression<unknown>).source, sourceText, sourceTokens)}`;
    if (node instanceof TypedLambdaExpression || hasExpressionType(node, ExpressionType.LambdaExpression))
    {
        const lambda = node as TypedLambdaExpression<(...args: unknown[]) => unknown>;
        const params: string[] = [];
        for (const parameter of lambda.parameters as readonly unknown[])
        {
            if (parameter instanceof ParameterExpression)
                params.push(parameter.name);
            else if (parameter && typeof parameter === 'object' && 'name' in parameter)
                params.push(String(parameter.name));
        }
        const body = isBlockStatement(lambda.body)
            ? block(lambda.body, [], 0, sourceText, sourceTokens)
            : expression(lambda.body, sourceText, sourceTokens);
        return `(${params.join(', ')}) => ${body}`;
    }
    if (node && typeof node === 'object' && 'type' in node && node.type === 'function-declaration')
    {
        const fn = node as unknown as FunctionDeclaration<unknown>;
        if (fn.isArrow)
            return `${fn.isAsync ? 'async ' : ''}(${parameters(fn.parameters, sourceText, sourceTokens)}) => ${block(fn.body, [], 0, sourceText, sourceTokens)}`;
        const name = fn.name && !fn.name.startsWith('anonymous<') ? ` ${fn.name}` : '';
        return `${fn.isAsync ? 'async ' : ''}function${fn.isGenerator ? '*' : ''}${name}(${parameters(fn.parameters, sourceText, sourceTokens)}) ${block(fn.body, [], 0, sourceText, sourceTokens)}`;
    }
    if (node instanceof TaggedTemplateExpression || hasExpressionType(node, ExpressionType.TaggedTemplateExpression))
    {
        const template = node as TaggedTemplateExpression;
        const tagless = template.tag && typeof template.tag === 'object' && 'value' in template.tag && template.tag.value === '';
        const tag = tagless
            ? ''
            : `${expression(template.tag, sourceText, sourceTokens)}`;
        return `${tag}\`${template.raw ?? expression(template.template, sourceText, sourceTokens)}\``;
    }
    if (node && typeof node === 'object' && 'type' in node && node.type === 'generic' && 'source' in node)
        return expression(node.source, sourceText, sourceTokens);
    if (node && typeof node === 'object' && 'type' in node && node.type === 'comment')
        return '';
    if (node && typeof node === 'object' && 'kind' in node && 'name' in node && typeof node.name === 'string')
        return typeName(node);
    const kind = node && typeof node === 'object' && 'type' in node ? String(node.type) : typeof node;
    const details = node && typeof node === 'object'
        ? ` (${node.constructor?.name ?? 'Object'}: ${Object.keys(node).join(', ')})`
        : '';
    throw new Error(`JavaScript emission does not support expression ${kind}${details}`);
}

function isBlockStatement(node: unknown): node is BlockStatement
{
    return !!node
        && typeof node === 'object'
        && 'statementKind' in node
        && node.statementKind === 'block'
        && 'statements' in node
        && Array.isArray(node.statements);
}

function parameters(items: FunctionDeclaration<unknown>['parameters'], sourceText?: string, sourceTokens: readonly SourceCommentToken[] = []): string
{
    return items.map(parameter =>
    {
        const name = typeof parameter.name === 'string' ? parameter.name : expression(parameter.name, sourceText, sourceTokens);
        const defaultValue = parameter.initializer ? ` = ${expression(parameter.initializer, sourceText, sourceTokens)}` : '';
        return `${parameter.rest ? '...' : ''}${name}${defaultValue}`;
    }).join(', ');
}

function functionDeclaration(fn: FunctionDeclaration<unknown>, depth: number, sourceText?: string, commentTokens: readonly SourceCommentToken[] = []): string
{
    const pad = '    '.repeat(depth);
    const generator = fn.isGenerator ? '*' : '';
    return `${pad}${fn.isAsync ? 'async ' : ''}function${generator} ${fn.name}(${parameters(fn.parameters, sourceText, commentTokens)}) ${block(fn.body, [], 0, sourceText, commentTokens)}`;
}

function block(statement: BlockStatement, prefixStatements: string[] = [], depth = 0, sourceText?: string, commentTokens: readonly SourceCommentToken[] = []): string
{
    const statements: string[] = [];
    let previousEnd = statement.loc?.start.offset ?? 0;
    for (const item of statement.statements)
    {
        const start = item.loc?.start.offset ?? previousEnd;
        statements.push(...commentsBetween(sourceText, commentTokens, previousEnd, start)
            .flatMap(comment => comment.split('\n').map(line => `${'    '.repeat(depth + 1)}${line}\n`)));
        statements.push(`${writeStatement(item, depth + 1, sourceText, commentTokens)}\n`);
        previousEnd = item.loc?.end.offset ?? start;
    }
    if (statement.loc?.end.offset !== undefined)
        statements.push(...commentsBetween(sourceText, commentTokens, previousEnd, statement.loc.end.offset)
            .flatMap(comment => comment.split('\n').map(line => `${'    '.repeat(depth + 1)}${line}\n`)));
    const prefix = prefixStatements.map(item => `${'    '.repeat(depth + 1)}${item}\n`);
    const superCallIndex = statements.findIndex(item => item.trimStart().startsWith('super('));
    const insertionIndex = superCallIndex < 0 ? 0 : superCallIndex + 1;
    statements.splice(insertionIndex, 0, ...prefix);
    return `{\n${statements.join('')}${'    '.repeat(depth)}}`;
}

function writeStatement(statement: Statement, depth = 0, sourceText?: string, commentTokens: readonly SourceCommentToken[] = []): string
{
    const pad = '    '.repeat(depth);
    if ('type' in statement && statement.type === 'function-declaration' && !('statementKind' in statement))
        return functionDeclaration(statement as unknown as FunctionDeclaration<unknown>, depth, sourceText, commentTokens);
    switch (statement.statementKind)
    {
        case 'block':
            return `${pad}${block(statement as BlockStatement, [], depth, sourceText, commentTokens)}`;
        case 'variable-declaration':
            {
                const declaration = statement as VariableDeclaration<unknown>;
                const name = typeof declaration.name === 'string' ? declaration.name : expression(declaration.name, sourceText, commentTokens);
                return `${pad}${!declaration.mutable ? 'const' : 'let'} ${name}${declaration.initializer ? ` = ${expression(declaration.initializer, sourceText, commentTokens, true)}` : ''};`;
            }
        case 'expression':
            return `${pad}${expression((statement as ExpressionStatement).expression, sourceText, commentTokens, true)};`;
        case 'return':
            {
                const result = statement as ReturnStatement;
                return `${pad}return${result.value ? ` ${expression(result.value, sourceText, commentTokens, true)}` : ''};`;
            }
        case 'if':
            {
                const conditional = statement as IfStatement;
                const otherwise = conditional.elseBranch ? ` else ${writeStatement(conditional.elseBranch, depth, sourceText, commentTokens).trimStart()}` : '';
                return `${pad}if (${expression(conditional.condition, sourceText, commentTokens)})\n${writeStatement(conditional.thenBranch, depth, sourceText, commentTokens).trimStart()}${otherwise}`;
            }
        case 'while':
            {
                const loop = statement as WhileStatement;
                return `${pad}while (${expression(loop.condition, sourceText, commentTokens)}) ${writeStatement(loop.body, depth, sourceText, commentTokens).trimStart()}`;
            }
        case 'do-while':
            {
                const loop = statement as DoWhileStatement;
                return `${pad}do ${writeStatement(loop.body, depth, sourceText, commentTokens).trimStart()} while (${expression(loop.condition, sourceText, commentTokens)});`;
            }
        case 'try':
            {
                const attempt = statement as TryStatement;
                const catchClause = attempt.catchBody
                    ? ` catch${attempt.catchVariable ? ` (${attempt.catchVariable})` : ''} ${block(attempt.catchBody, [], depth, sourceText, commentTokens)}`
                    : '';
                const finallyClause = attempt.finallyBody ? ` finally ${block(attempt.finallyBody, [], depth, sourceText, commentTokens)}` : '';
                return `${pad}try ${block(attempt.body, [], depth, sourceText, commentTokens)}${catchClause}${finallyClause}`;
            }
        case 'for':
            {
                const loop = statement as ForStatement;
                if (loop.loopType === 'traditional')
                {
                    const initializer = loop.initializer ? writeStatement(loop.initializer, 0, sourceText, commentTokens).trim().replace(/;$/, '') : '';
                    const condition = loop.condition ? expression(loop.condition, sourceText, commentTokens) : '';
                    const increment = loop.increment ? expression(loop.increment, sourceText, commentTokens) : '';
                    return `${pad}for (${initializer}; ${condition}; ${increment}) ${writeStatement(loop.body, depth, sourceText, commentTokens).trimStart()}`;
                }
                const variable = typeof loop.variable === 'string' ? loop.variable : expression(loop.variable, sourceText, commentTokens);
                if (loop.loopType === 'for-in')
                    return `${pad}for (${!loop.mutable ? 'const' : 'let'} ${variable} in ${expression(loop.object, sourceText, commentTokens)}) ${writeStatement(loop.body, depth, sourceText, commentTokens).trimStart()}`;
                return `${pad}for (${!loop.mutable ? 'const' : 'let'} ${variable} of ${expression(loop.iterable, sourceText, commentTokens)}) ${writeStatement(loop.body, depth, sourceText, commentTokens).trimStart()}`;
            }
        case 'switch':
            {
                const selection = statement as SwitchStatement;
                const branches = selection.cases.map(item =>
                {
                    const body = item.body.map(child => writeStatement(child, depth + 2, sourceText, commentTokens)).filter(Boolean).join('\n');
                    return `${pad}    case ${expression(item.pattern, sourceText, commentTokens)}:\n${body}${item.arrow ? `${body ? '\n' : ''}${pad}        break;` : ''}`;
                });
                if (selection.defaultCase)
                {
                    const body = selection.defaultCase.map(child => writeStatement(child, depth + 2, sourceText, commentTokens)).filter(Boolean).join('\n');
                    branches.push(`${pad}    default:\n${body}`);
                }
                return `${pad}switch (${expression(selection.expression, sourceText, commentTokens)}) {\n${branches.join('\n')}\n${pad}}`;
            }
        case 'break':
        case 'continue':
            return `${pad}${statement.statementKind};`;
        case 'function-declaration':
            return '';
        case 'import-declaration':
            return `${pad}${writeImport(statement as unknown as ImportDeclaration, false, sourceText)}`;
        case 'class-declaration':
            return writeClass(statement as ClassDeclaration<unknown>, depth, sourceText, commentTokens);
        case 'enum-declaration':
            return writeEnum(statement as unknown as EnumDeclaration, depth, sourceText, commentTokens);
        case 'interface-declaration':
        case 'type-alias-declaration':
            return '';
        default:
            throw new Error(`JavaScript emission does not support statement '${statement.statementKind ?? ('type' in statement ? statement.type : 'unknown')}'`);
    }
}

function moduleSpecifier(declaration: ImportDeclaration, sourceText?: string): string
{
    const start = declaration.loc?.start.offset;
    const end = declaration.loc?.end.offset;
    if (sourceText && start !== undefined)
    {
        const source = sourceText.slice(start, end ?? sourceText.length);
        const match = /\bfrom\s+(['"])(?:\\.|[^\\])*?\1/.exec(source);
        const quote = match?.[1];
        if (match && quote)
            return match[0].slice(match[0].indexOf(quote));
    }
    return JSON.stringify(declaration.from);
}

function writeImport(statement: ImportDeclaration, includeTypes = false, sourceText?: string): string
{
    const imported = includeTypes ? statement.imports : statement.imports.filter(item => !item.typeOnly);
    if (imported.length === 0)
        return '';
    if (imported.some(item => item.name === '*'))
    {
        const namespace = imported.find(item => item.name === '*')!;
        return `import ${includeTypes && namespace.typeOnly ? 'type ' : ''}* as ${namespace.alias ?? 'module'} from ${moduleSpecifier(statement, sourceText)};`;
    }
    const defaults = imported.filter(item => item.default);
    const named = imported.filter(item => !item.default);
    const allTypeOnly = includeTypes && imported.every(item => item.typeOnly);
    const specifiers = [
        ...defaults.map(item => item.alias ?? item.name),
        ...(named.length ? [`{ ${named.map(item => `${includeTypes && item.typeOnly && !allTypeOnly ? 'type ' : ''}${item.alias ? `${item.name} as ${item.alias}` : item.name}`).join(', ')} }`] : []),
    ];
    return `import ${allTypeOnly ? 'type ' : ''}${specifiers.join(', ')} from ${moduleSpecifier(statement, sourceText)};`;
}

function writeDeclarationImport(statement: ImportDeclaration, sourceText: string | undefined, declarationText: string): string
{
    const identifiers = new Set(declarationText.match(/[A-Za-z_$][\w$]*/g) ?? []);
    const imports = statement.imports.filter(item => identifiers.has(item.alias ?? item.name));
    return writeImport({ ...statement, imports }, true, sourceText);
}

function typeParameters(items: { name: string; constraint?: unknown; default?: unknown }[] | undefined): string
{
    if (!items?.length)
        return '';
    return `<${items.map(item => `${typeof item.name === 'string' ? declarationTypeName(item.name) : 'T'}${item.constraint ? ` extends ${typeName(item.constraint)}` : ''}${item.default ? ` = ${typeName(item.default)}` : ''}`).join(', ')}>`;
}

function writeClass(statement: ClassDeclaration<unknown>, depth: number, sourceText?: string, commentTokens: readonly SourceCommentToken[] = []): string
{
    const pad = '    '.repeat(depth);
    const base = statement.extends ? ` extends ${expression(statement.extends, sourceText, commentTokens)}` : '';
    const members: string[] = [];
    const classMembers: { offset: number; start: number; end: number; text: string }[] = [];
    for (const property of statement.properties)
    {
        const start = property.loc?.start.offset;
        const end = property.loc?.end.offset;
        if (start !== undefined && end !== undefined)
            classMembers.push({
                offset: start,
                start,
                end,
                text: `${'    '.repeat(depth + 1)}${property.static ? 'static ' : ''}${classMemberName(property.name)}${property.initializer ? ` = ${expression(property.initializer, sourceText, commentTokens)}` : ''};`,
            });
    }
    const constructor = statement.constructor as ClassMethod<unknown> | undefined;
    for (const parameter of constructor?.parameters ?? [])
    {
        if (parameter.propertyModifiers && typeof parameter.name === 'string'
            && !statement.properties.some(property => property.name === parameter.name))
            members.push(`${'    '.repeat(depth + 1)}${classMemberName(parameter.name)};`);
    }

    const methods: (Located & ClassMethod<unknown>)[] = [...statement.methods];
    if (statement.constructor)
        methods.push(statement.constructor as Located & ClassMethod<unknown>);
    for (const method of methods)
    {
        if (!method.body)
            continue;
        const parameterProperties = method.name === 'constructor'
            ? method.parameters
                .flatMap(parameter => parameter.propertyModifiers && typeof parameter.name === 'string'
                    ? [`this.${classMemberName(parameter.name)} = ${parameter.name};`]
                    : [])
            : [];
        const start = method.loc?.start.offset;
        const end = method.loc?.end.offset;
        if (start !== undefined && end !== undefined)
            classMembers.push({
                offset: method.loc?.start.offset ?? Number.MAX_SAFE_INTEGER,
                start,
                end,
                text: `${'    '.repeat(depth + 1)}${method.static ? 'static ' : ''}${method.isAsync ? 'async ' : ''}${classMemberName(method.name)}(${parameters(method.parameters, sourceText, commentTokens)}) ${method.body ? block(method.body, parameterProperties, depth + 1, sourceText, commentTokens) : '{}'}`,
            });
    }
    for (const accessor of statement.accessors)
    {
        if (accessor.isAbstract || !accessor.body)
            continue;
        const accessorParameters = accessor.parameters?.map(parameter =>
            typeof parameter.name === 'string' ? parameter.name : expression(parameter.name, sourceText, commentTokens)).join(', ') ?? '';
        const start = accessor.loc?.start.offset;
        const end = accessor.loc?.end.offset;
        if (start !== undefined && end !== undefined)
            classMembers.push({
                offset: accessor.loc?.start.offset ?? Number.MAX_SAFE_INTEGER,
                start,
                end,
                text: `${'    '.repeat(depth + 1)}${accessor.static ? 'static ' : ''}${accessor.kind} ${classMemberName(accessor.name)}(${accessorParameters}) ${accessor.body ? block(accessor.body, [], depth + 1, sourceText, commentTokens) : '{}'}`,
            });
    }
    let previousEnd = statement.loc?.start.offset ?? 0;
    for (const member of classMembers.sort((left, right) => left.offset - right.offset))
    {
        members.push(...commentsBetween(sourceText, commentTokens, previousEnd, member.start)
            .flatMap(comment => comment.split('\n').map(line => `${'    '.repeat(depth + 1)}${line}`)));
        members.push(member.text);
        previousEnd = member.end;
    }
    if (statement.loc?.end.offset !== undefined)
        members.push(...commentsBetween(sourceText, commentTokens, previousEnd, statement.loc.end.offset)
            .flatMap(comment => comment.split('\n').map(line => `${'    '.repeat(depth + 1)}${line}`)));
    return `${pad}class ${statement.name}${base} {\n${members.join('\n')}${members.length ? '\n' : ''}${pad}}`;
}

function writeEnum(statement: EnumDeclaration, depth: number, sourceText?: string, commentTokens: readonly SourceCommentToken[] = []): string
{
    const pad = '    '.repeat(depth);
    const name = statement.name;
    const entries: string[] = [];
    let previousEnd = statement.loc?.start.offset ?? 0;
    for (const member of statement.members)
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
    const sourceEnd = statement.loc?.end.offset;
    const hasTrailingSemicolon = sourceText !== undefined && sourceEnd !== undefined
        && (sourceText.slice(0, sourceEnd).trimEnd().endsWith(';') || sourceText.slice(sourceEnd).trimStart().startsWith(';'));
    return `${pad}var ${name};\n${pad}(function (${name}) {\n${entries.join('\n')}\n${pad}})(${name} || (${name} = {}));${hasTrailingSemicolon ? '\n;' : ''}`;
}

function writeExport(statement: { exports?: { name: string; alias?: string; typeOnly?: boolean }[]; declaration?: Statement }, declaration: ImportDeclaration | undefined, includeTypes: boolean, sourceText?: string): string
{
    const allSpecifiers = statement.exports?.length ? statement.exports : declaration?.imports ?? [];
    const allTypeOnly = includeTypes && allSpecifiers.length > 0 && allSpecifiers.every(item => item.typeOnly);
    const formatSpecifier = (item: { name: string; alias?: string | undefined; typeOnly?: boolean | undefined }) =>
        `${includeTypes && item.typeOnly && !allTypeOnly ? 'type ' : ''}${item.alias ? `${item.name} as ${item.alias}` : item.name}`;
    const specifiers = (statement.exports ?? [])
        .filter(item => includeTypes || !item.typeOnly)
        .map(formatSpecifier);
    if (declaration)
    {
        const from = moduleSpecifier(declaration, sourceText);
        if (declaration.imports.some(item => item.name === '*'))
        {
            const namespace = declaration.imports.find(item => item.name === '*')!;
            if (namespace.typeOnly && !includeTypes)
                return '';
            const typePrefix = namespace.typeOnly ? 'type ' : '';
            return namespace.alias
                ? `export ${typePrefix}* as ${namespace.alias} from ${from};`
                : `export ${typePrefix}* from ${from};`;
        }
        const imports = declaration.imports.filter(item => includeTypes || !item.typeOnly);
        const named = specifiers.length ? specifiers : imports.map(formatSpecifier);
        if (!named.length)
            return declaration.imports.length === 0 && !statement.exports?.length
                ? `export {} from ${from};`
                : '';
        return `export ${allTypeOnly ? 'type ' : ''}{ ${named.join(', ')} } from ${from};`;
    }
    if (!specifiers.length)
        return '';
    return `export ${allTypeOnly ? 'type ' : ''}{ ${specifiers.join(', ')} };`;
}

function typeName(type: unknown): string
{
    if (!type || typeof type !== 'object' || !('kind' in type))
        return 'unknown';
    const value = type as { kind: string; name?: string; value?: unknown; members?: unknown[]; typeArgs?: unknown[]; base?: unknown; elements?: { type: unknown; optional?: boolean; rest?: boolean }[]; parameters?: { name: string; type: unknown; optional?: boolean; rest?: boolean }[]; returnType?: unknown; properties?: Map<unknown, { type: unknown; optional?: boolean; readonly?: boolean }>; constraint?: unknown; checkType?: unknown; extendsType?: unknown; trueType?: unknown; falseType?: unknown };
    switch (value.kind)
    {
        case 'primitive':
        case 'typeParam':
        case 'infer':
            return value.name ? declarationTypeName(value.name) : 'unknown';
        case 'literal':
            return typeof value.value === 'string' ? `'${value.value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'` : String(value.value);
        case 'typeRef':
            {
                const name = value.name ? declarationTypeName(value.name) : value.base ? typeName(value.base) : 'unknown';
                if (name.endsWith('[]') && value.typeArgs?.length === 1)
                    return `${typeName(value.typeArgs[0])}[]`;
                return `${name}${value.typeArgs?.length ? `<${value.typeArgs.map(typeName).join(', ')}>` : ''}`;
            }
        case 'union':
        case 'intersection':
            return value.members?.map(typeName).join(value.kind === 'union' ? ' | ' : ' & ') ?? 'unknown';
        case 'tuple':
            return `[${value.elements?.map(element => `${element.rest ? '...' : ''}${typeName(element.type)}${element.optional ? '?' : ''}`).join(', ') ?? ''}]`;
        case 'function':
            return `(${value.parameters?.map(parameter => `${parameter.rest ? '...' : ''}${parameter.name}${parameter.optional ? '?' : ''}: ${typeName(parameter.type)}`).join(', ') ?? ''}) => ${typeName(value.returnType)}`;
        case 'generic':
            return value.name ? declarationTypeName(value.name) : value.base ? typeName(value.base) : 'unknown';
        case 'native':
            return value.name ?? 'number';
        case 'object':
            {
                const properties = value.properties ? Array.from(value.properties, ([key, property]) =>
                    `${property.readonly ? 'readonly ' : ''}${String(key)}${property.optional ? '?' : ''}: ${typeName(property.type)};`) : [];
                return `{ ${properties.join(' ')} }`;
            }
        case 'class':
        case 'enum':
            return value.name === 'String' ? 'string' : value.name ? declarationTypeName(value.name) : 'unknown';
        case 'conditional':
            return `${typeName(value.checkType)} extends ${typeName(value.extendsType)} ? ${typeName(value.trueType)} : ${typeName(value.falseType)}`;
        default:
            return 'unknown';
    }
}

function declarationTypeName(name: string): string
{
    return name.replace(/\$box$/, '');
}

function declarationParameters(parameters: readonly ParameterDeclaration<unknown>[]): string
{
    return parameters.map(parameter =>
    {
        const name = typeof parameter.name === 'string' ? parameter.name : 'arg';
        const optional = parameter.optional || parameter.initializer !== undefined;
        return `${parameter.rest ? '...' : ''}${name}${optional ? '?' : ''}: ${typeName(parameter.declaredType)}`;
    }).join(', ');
}

function writeDeclaration(statement: Statement, sourceText?: string, commentTokens: readonly SourceCommentToken[] = []): string
{
    if ('type' in statement && statement.type === 'function-declaration' && !('statementKind' in statement))
    {
        const fn = statement as unknown as FunctionDeclaration<unknown>;
        return `export declare function ${fn.name}${typeParameters(fn.generic)}(${declarationParameters(fn.parameters)}): ${typeName(fn.returnType)};`;
    }
    switch (statement.statementKind)
    {
        case 'interface-declaration':
            {
                const declaration = statement as InterfaceDeclaration<unknown>;
                const members = [
                    ...declaration.properties.map(property => ({
                        loc: property.loc,
                        text: `${property.readonly ? 'readonly ' : ''}${declarationMemberName(property.name)}${property.optional ? '?' : ''}: ${typeName(property.type)};`,
                    })),
                    ...declaration.methods.map(method => ({
                        loc: method.loc,
                        text: `${declarationMemberName(method.name)}${typeParameters(method.generic)}(${declarationParameters(method.parameters)}): ${typeName(method.returnType)};`,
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
                return `export interface ${declaration.name}${typeParameters(declaration.types)}${declaration.extends.length ? ` extends ${declaration.extends.map(typeName).join(', ')}` : ''} {\n${lines.join('\n')}\n}`;
            }
        case 'type-alias-declaration':
            {
                const declaration = statement as unknown as TypeAliasDeclaration<unknown>;
                const name = (declaration.source as { name?: string }).name ?? 'Unknown';
                const generic = (declaration.source as { typeParams?: { name: string }[] }).typeParams;
                return `export type ${name}${typeParameters(generic)} = ${typeName(declaration.type)};`;
            }
        case 'enum-declaration':
            {
                const declaration = statement as unknown as EnumDeclaration;
                const members: string[] = [];
                let previousEnd = declaration.loc?.start.offset ?? 0;
                for (const member of declaration.members)
                {
                    const comments = leadingComments(sourceText, commentTokens, previousEnd, member.loc.start.offset, undefined, false)
                        .flatMap(comment => comment.split('\n').map(line => `    ${line}`));
                    members.push([...comments, `    ${member.name} = ${typeof member.value === 'string' ? JSON.stringify(member.value) : member.value}`].join('\n'));
                    previousEnd = member.loc.end.offset;
                }
                return `export declare enum ${declaration.name} {\n${members.join(',\n')}\n}`;
            }
        case 'class-declaration':
            {
                const declaration = statement as ClassDeclaration<unknown>;
                const parameterProperties = declaration.constructor?.parameters.flatMap(parameter =>
                {
                    if (!parameter.propertyModifiers || typeof parameter.name !== 'string'
                        || declaration.properties.some(property => property.name === parameter.name))
                        return [];
                    const modifiers = parameter.propertyModifiers;
                    const visibility = modifiers.visibility && modifiers.visibility !== 'public' ? `${modifiers.visibility} ` : '';
                    return [`${visibility}${modifiers.isReadonly ? 'readonly ' : ''}${declarationMemberName(parameter.name)}: ${typeName(parameter.declaredType)};`];
                }) ?? [];
                const members = [
                    ...declaration.properties.map(property => ({
                        loc: property.loc,
                        text: `${property.readonly ? 'readonly ' : ''}${declarationMemberName(property.name)}${property.optional ? '?' : ''}: ${typeName(property.type)};`,
                    })),
                    ...(declaration.constructor ? [{
                        loc: declaration.constructor.loc,
                        text: `constructor(${declarationParameters(declaration.constructor.parameters)});`,
                    }] : []),
                    ...declaration.accessors.map(accessor => ({
                        loc: accessor.loc,
                        text: accessor.kind === 'get'
                            ? `${accessor.visibility !== 'public' ? `${accessor.visibility} ` : ''}${accessor.static ? 'static ' : ''}get ${declarationMemberName(accessor.name)}(): ${typeName(accessor.returnType ?? accessor.type)};`
                            : `${accessor.visibility !== 'public' ? `${accessor.visibility} ` : ''}${accessor.static ? 'static ' : ''}set ${declarationMemberName(accessor.name)}(${declarationParameters(accessor.parameters ?? [])});`,
                    })),
                    ...declaration.methods.map(method => ({
                        loc: method.loc,
                        text: `${declarationMemberName(method.name)}${typeParameters(method.generic)}(${declarationParameters(method.parameters)}): ${typeName(method.returnType)};`,
                    })),
                ].sort((left, right) => (left.loc?.start.offset ?? Number.MAX_SAFE_INTEGER) - (right.loc?.start.offset ?? Number.MAX_SAFE_INTEGER));
                const lines = parameterProperties.map(member => `    ${member}`);
                let previousEnd = declaration.loc?.start.offset ?? 0;
                for (const member of members)
                {
                    const start = member.loc?.start.offset ?? previousEnd;
                    for (const comment of leadingComments(sourceText, commentTokens, previousEnd, start, undefined, false))
                        lines.push(...indentComment(comment, '    '));
                    lines.push(`    ${member.text}`);
                    previousEnd = member.loc?.end.offset ?? start;
                }
                return `export declare class ${declaration.name}${typeParameters(declaration.types)}${declaration.extends ? ` extends ${expression(declaration.extends)}` : ''} {\n${lines.join('\n')}\n}`;
            }
        case 'function-declaration':
            return '';
        case 'variable-declaration':
            {
                const declaration = statement as VariableDeclaration<unknown>;
                if (typeof declaration.name !== 'string')
                    return '';
                return `export declare ${declaration.mutable ? 'let' : 'const'} ${declaration.name}: ${typeName(declaration.declaredType)};`;
            }
        default:
            return '';
    }
}

function emitProgram(program: Program, sourceText?: string, commentTokens: readonly SourceCommentToken[] = []): JavaScriptOutput
{
    const code: string[] = [];
    const declarations: string[] = [];
    const codeMappings: SourceMapEntry[] = [];
    const declarationMappings: SourceMapEntry[] = [];
    const hasExports = program.statements.some(statement => statement.statementKind === 'export-declaration');
    const isModule = program.statements.some(statement =>
        statement.statementKind === 'import-declaration' || statement.statementKind === 'export-declaration');
    const declarationText = program.statements
        .filter(statement => statement.statementKind === 'export-declaration')
        .map(statement =>
        {
            const exported = statement as unknown as { declaration?: Statement };
            return exported.declaration && exported.declaration.statementKind !== 'import-declaration'
                ? writeDeclaration(exported.declaration, sourceText, commentTokens)
                : '';
        })
        .join('\n');
    const emittedCodeComments = new Set<string>();
    const emittedDeclarationComments = new Set<string>();
    let codeLine = 0;
    let declarationLine = 0;
    const appendComments = (output: string[], line: number, comments: string[]): number =>
    {
        if (comments.length === 0)
            return line;
        const text = comments.join('\n');
        output.push(text);
        return line + (text.match(/\n/g)?.length ?? 0) + 1;
    };
    const append = (output: string[], mappings: SourceMapEntry[], text: string, statement: Statement, line: number, sourceMapEntries?: SourceMapEntry[]): number =>
    {
        if (text)
        {
            if (sourceMapEntries)
                mappings.push(...sourceMapEntries);
            else
            {
                const mapping = sourceMapEntry(statement, line);
                if (mapping)
                    mappings.push(mapping);
            }
            output.push(text);
            return line + (text.match(/\n/g)?.length ?? 0) + 1;
        }
        return line;
    };

    const firstStatementStart = program.statements[0]?.loc?.start.offset ?? 0;
    const sourcePath = program.statements[0]?.loc?.start.source ?? program.statements[0]?.loc?.source;
    const fileCodeComments = fileLeadingComments(sourceText, commentTokens, emittedCodeComments);
    const fileDeclarationComments = fileLeadingComments(sourceText, commentTokens, emittedDeclarationComments)
        .filter(comment => comment.startsWith('/**'));
    if (sourcePath)
    {
        codeMappings.push(...sourceMapCommentEntries(fileCodeComments, sourceText, commentTokens, 0, codeLine, 0, sourcePath));
        declarationMappings.push(...sourceMapCommentEntries(fileDeclarationComments, sourceText, commentTokens, 0, declarationLine, 0, sourcePath));
    }
    codeLine = appendComments(code, codeLine, fileCodeComments);
    declarationLine = appendComments(declarations, declarationLine, fileDeclarationComments);
    let previousStatementEnd = firstStatementStart;
    for (const statement of program.statements)
    {
        const statementStart = statement.loc?.start.offset ?? previousStatementEnd;
        const statementEnd = statement.loc?.end.offset ?? statementStart;
        const codeComments = commentsBeforeStatement(sourceText, commentTokens, previousStatementEnd, statementStart, emittedCodeComments);
        const declarationComments = commentsBeforeStatement(sourceText, commentTokens, previousStatementEnd, statementStart, emittedDeclarationComments, false);
        if (statement.statementKind === 'export-declaration')
        {
            const exported = statement as unknown as { declaration?: Statement; exports?: { name: string; alias?: string; typeOnly?: boolean }[] };
            if (exported.declaration)
            {
                if (exported.declaration.statementKind === 'import-declaration')
                {
                    const importDeclaration = exported.declaration as unknown as ImportDeclaration;
                    const emitted = writeExport(exported, importDeclaration, false, sourceText);
                    if (emitted)
                    {
                        codeLine = appendComments(code, codeLine, codeComments);
                        codeLine = append(code, codeMappings, emitted, exported.declaration, codeLine);
                    }
                    const declaration = writeExport(exported, importDeclaration, true, sourceText);
                    if (declaration)
                    {
                        declarationLine = appendComments(declarations, declarationLine, declarationComments);
                        const mappings = [
                            ...(sourceMapEntriesForText(statement, declaration, declarationLine, sourceText, commentTokens) ?? []),
                            ...declarationStructureMapEntries(statement, importDeclaration, declaration, declarationLine, sourceText, commentTokens),
                        ];
                        declarationLine = append(declarations, declarationMappings, declaration, statement, declarationLine, mappings);
                    }
                }
                else
                {
                    const emitted = writeStatement(exported.declaration, 0, sourceText, commentTokens);
                    if (emitted)
                    {
                        const statementText = `export ${emitted}`;
                        const statementSource = statement.loc?.start.source ?? exported.declaration.loc?.start.source;
                        if (statementSource)
                            codeMappings.push(...sourceMapCommentEntries(codeComments, sourceText, commentTokens, previousStatementEnd, codeLine, 0, statementSource));
                        codeLine = appendComments(code, codeLine, codeComments);
                        const enumDeclaration = exported.declaration.statementKind === 'enum-declaration'
                            ? exported.declaration as unknown as EnumDeclaration
                            : undefined;
                        const specificMappings = enumDeclaration
                            ? enumSourceMapEntries(statement, enumDeclaration, statementText, codeLine, sourceText, commentTokens)
                            : undefined;
                        codeLine = append(code, codeMappings, statementText, enumDeclaration ? statement : exported.declaration, codeLine, specificMappings);
                    }
                    const declaration = writeDeclaration(exported.declaration, sourceText, commentTokens);
                    if (declaration)
                    {
                        const statementSource = statement.loc?.start.source ?? exported.declaration.loc?.start.source;
                        if (statementSource)
                            declarationMappings.push(...sourceMapCommentEntries(declarationComments, sourceText, commentTokens, previousStatementEnd, declarationLine, 0, statementSource));
                        declarationLine = appendComments(declarations, declarationLine, declarationComments);
                        const declarationEnum = exported.declaration.statementKind === 'enum-declaration'
                            ? exported.declaration as unknown as EnumDeclaration
                            : undefined;
                        const declarationTokens = declarationEnum?.members[0]
                            ? commentTokens.filter(token => token.start < declarationEnum.members[0]!.loc.start.offset)
                            : commentTokens;
                        const mappings = [
                            ...(sourceMapEntriesForText(statement, declaration, declarationLine, sourceText, declarationTokens, declarationEnum ? new Set(['export']) : undefined) ?? []),
                            ...declarationStructureMapEntries(statement, exported.declaration, declaration, declarationLine, sourceText, commentTokens),
                        ];
                        declarationLine = append(declarations, declarationMappings, declaration, statement, declarationLine, mappings);
                    }
                }
            }
            else if (exported.exports?.length)
            {
                const emitted = writeExport(exported, undefined, false, sourceText);
                if (emitted)
                {
                    codeLine = appendComments(code, codeLine, codeComments);
                    codeLine = append(code, codeMappings, emitted, statement, codeLine);
                }
                const declaration = writeExport(exported, undefined, true, sourceText);
                if (declaration)
                {
                    declarationLine = appendComments(declarations, declarationLine, declarationComments);
                    const mappings = sourceMapEntriesForText(statement, declaration, declarationLine, sourceText, commentTokens);
                    declarationLine = append(declarations, declarationMappings, declaration, statement, declarationLine, mappings);
                }
            }
            previousStatementEnd = Math.max(previousStatementEnd, statementEnd);
            continue;
        }
        const emitted = writeStatement(statement, 0, sourceText, commentTokens);
        if (emitted)
        {
            codeLine = appendComments(code, codeLine, codeComments);
            codeLine = append(code, codeMappings, emitted, statement, codeLine);
        }
        if (statement.statementKind === 'import-declaration')
        {
            const declaration = hasExports
                ? writeDeclarationImport(statement as unknown as ImportDeclaration, sourceText, declarationText)
                : '';
            if (declaration)
            {
                const source = statement.loc?.start.source ?? statement.loc?.source;
                if (source)
                    declarationMappings.push(...sourceMapCommentEntries(declarationComments, sourceText, commentTokens, previousStatementEnd, declarationLine, 0, source));
                declarationLine = appendComments(declarations, declarationLine, declarationComments);
                const mappings = [
                    ...(sourceMapEntriesForText(statement, declaration, declarationLine, sourceText, commentTokens) ?? []),
                    ...declarationStructureMapEntries(statement, statement, declaration, declarationLine, sourceText, commentTokens),
                ];
                declarationLine = append(declarations, declarationMappings, declaration, statement, declarationLine, mappings);
            }
        }
        previousStatementEnd = Math.max(previousStatementEnd, statementEnd);
    }
    const trailingCodeComments = leadingComments(sourceText, commentTokens, previousStatementEnd, sourceText?.length ?? previousStatementEnd, emittedCodeComments);
    if (sourcePath)
        codeMappings.push(...sourceMapCommentEntries(trailingCodeComments, sourceText, commentTokens, previousStatementEnd, codeLine, 0, sourcePath));
    codeLine = appendComments(code, codeLine, trailingCodeComments);
    if (!hasExports && isModule)
    {
        declarations.push('export {};');
        declarationLine++;
    }
    return {
        code: code.length ? `${code.join('\n')}\n` : '',
        declaration: declarations.length ? `${declarations.join('\n')}\n` : '',
        sourceMap: createSourceMap(codeMappings),
        declarationMap: createSourceMap(declarationMappings),
    };
}

export class JavaScriptCodeGenerator extends PhaseHolder<
    unknown,
    'emit',
    JavaScriptContext,
    LocatedASTNode,
    LocatedASTNode,
    JavaScriptOutput,
    JavaScriptOutput,
    ExpressionLite,
    JavaScriptCodeGenerator
> implements CodeGenerator<unknown, JavaScriptContext, JavaScriptOutput, JavaScriptCodeGenerator>
{
    constructor()
    {
        super('emit');
    }

    readonly phaseRoot = 'emit';
    readonly supportedTargets = [CompilationTarget.JavaScript];

    createContext(previous: PipelineContext<any>, _loader: ExtensionLoader<unknown>, options: CompilationOptions<unknown>): JavaScriptContext
    {
        return new JavaScriptContext(options, previous.executedPhases);
    }

    can_emit(node: LocatedASTNode): node is Located & Program
    {
        return 'statementKind' in node && node.statementKind === 'program';
    }

    emit(node: LocatedASTNode, context: JavaScriptContext, _root: JavaScriptCodeGenerator, _previous?: ExpressionLite): PipelineRunResult<JavaScriptOutput>
    {
        if (!this.can_emit(node))
            return context.reportUnrecoverableError('JavaScript emission requires a program node', node.loc);
        try
        {
            const parseContext = context.executedPhases.parse as { sourceText?: string; tokens?: SourceCommentToken[] } | undefined;
            return context.pass(emitProgram(node, parseContext?.sourceText, parseContext?.tokens));
        }
        catch (error)
        {
            if (error instanceof Error && error.message.startsWith('JavaScript emission does not support'))
                return context.reportUnrecoverableError(error.message, node.loc);
            throw error;
        }
    }
}
