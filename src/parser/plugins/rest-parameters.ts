import { Token } from '../helpers/token.js';
import { StringCursor, type Parser } from '../parser.js';
import { escapeRegex } from '../helpers/_uncategorized.js';

export interface RestDelimiters
{
    start: Token;
    ends: Token[];
}

export function delimitedOperatorDelimiters(operator: string, partCount: number): RestDelimiters | undefined
{
    const parts = operator.split(',');
    if (parts.some(part => part.length === 0))
        return undefined;

    if (parts.length !== partCount + 1 && parts.length !== partCount)
        return undefined;

    return {
        start: new Token(parts[0]!),
        ends: parts.slice(1).map(part => new Token(part))
    };
}

export function hasDelimitedEndAhead(
    source: StringCursor,
    operator: string,
    partCount: number,
    restParameters: readonly boolean[] = [],
    parser: Parser<any>,
): boolean
{
    const delimiters = delimitedOperatorDelimiters(operator, partCount);
    if (!delimiters)
        return false;

    const view = source.freeze();
    let offset = source.offset + delimiters.start.value.length;
    for (const [index, end] of delimiters.ends.entries())
    {
        const newOffset = findDelimitedEnd(view, offset, end.value, parser);
        if (newOffset < 0 || (!restParameters[index] && newOffset == offset))
            return false;
        offset = newOffset + end.value.length;
    }
    return true;
}

function findDelimitedEnd(
    source: StringCursor,
    offset: number,
    delimiter: string,
    parser: Parser<any>,
): number
{
    const nesting: string[] = [];
    const pairs = parser.delimiterPairs;
    const maxOffset = Math.min(source.length, offset + 10000);
    const eventPattern = createDelimitedEventPattern(delimiter, pairs, parser.endOfStatement);

    source.offset = offset;
    while (source.offset <= maxOffset - delimiter.length)
    {
        const event = source.readUntil(eventPattern);
        if (!event || source.offset > maxOffset - delimiter.length)
            break;

        const value = event[0]!;
        if (nesting.length === 0 && parser.endOfStatement.test(value))
            return -1;

        if (nesting.length === 0 && value === delimiter)
            return source.offset;

        if (isIgnoredLexicalEvent(value, pairs))
        {
            source.offset += value.length;
            continue;
        }

        const close = pairs.get(value);
        if (close)
        {
            if (close === value && nesting.at(-1) === value)
                nesting.pop();
            else
                nesting.push(close);
            source.offset += value.length;
            continue;
        }

        if (pairsHasClose(pairs, value))
        {
            if (nesting.at(-1) !== value)
                return -1;
            nesting.pop();
            source.offset += value.length;
            continue;
        }

        source.offset += value.length;
    }

    return -1;
}

function createDelimitedEventPattern(delimiter: string, pairs: ReadonlyMap<string, string>, endOfStatement: RegExp): RegExp
{
    const tokens = new Set([delimiter, ...pairs.keys(), ...pairs.values()]);
    const tokenPattern = [...tokens]
        .sort((left, right) => right.length - left.length)
        .map(escapeRegex)
        .join('|');
    const source = String.raw`(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\x60(?:\\.|[^\x60\\])*\x60|${endOfStatement.source}|${tokenPattern})`;
    return new RegExp(source, 'g');
}

function isIgnoredLexicalEvent(value: string, pairs: ReadonlyMap<string, string>): boolean
{
    if (value.startsWith('//') || value.startsWith('/*'))
        return true;
    return !pairs.has(value) && !pairsHasClose(pairs, value);
}

function pairsHasClose(pairs: ReadonlyMap<string, string>, character: string): boolean
{
    for (const close of pairs.values())
        if (close === character)
            return true;
    return false;
}

/** Infer the delimiters encoded by an operator with trailing rest parameters. */
export function restDelimiters(operator: string, restCount: number): RestDelimiters | undefined
{
    if (restCount < 1 || operator.length < restCount + 1)
        return undefined;

    const start = new Token(operator[0]!);
    const remainder = operator.slice(1);

    if (restCount === 1)
        return { start, ends: [new Token(remainder.startsWith(',') ? remainder.slice(1) : remainder)] };

    const nextStart = remainder.search(/[([{]/);
    if (nextStart < 1 || nextStart === remainder.length - 1)
        return undefined;

    return {
        start,
        ends: [new Token(remainder.slice(0, nextStart + 1)), new Token(remainder.slice(nextStart + 1))]
    };
}