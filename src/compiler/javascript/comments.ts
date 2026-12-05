import type { SourceCommentToken } from './source-map.js';

export function commentsBetween(sourceText: string | undefined, tokens: readonly SourceCommentToken[], start: number, end: number, emitted?: Set<string>): string[]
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

export function leadingComments(sourceText: string | undefined, tokens: readonly SourceCommentToken[], start: number, end: number, emitted?: Set<string>, includeDetached = true): string[]
{
    const comments = commentsBetween(sourceText, tokens, start, end, emitted);
    if (includeDetached || comments.length === 0)
        return comments;
    return comments.filter(comment => comment.startsWith('/**'));
}

export function commentsBeforeStatement(sourceText: string | undefined, tokens: readonly SourceCommentToken[], previousEnd: number, statementStart: number, emitted: Set<string>, includeDetached = true): string[]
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

export function indentComment(comment: string, indent: string): string[]
{
    const lines = comment.split('\n');
    lines[0] = `${indent}${lines[0]}`;
    return lines;
}

export function fileLeadingComments(sourceText: string | undefined, tokens: readonly SourceCommentToken[], emitted: Set<string>): string[]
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
