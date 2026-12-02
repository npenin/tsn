/**
 * The type-position `borrow` forms of `owned` declarations. The declared type stays `T`; the declaration records the borrow.
 *
 *     p: borrow readonly T            p: borrow T
 *     ): borrow(x, y) readonly T      ): borrow(x) T      ): borrow readonly T
 */
import type { ParseContext, Parser } from '../parser/parser.js';
import { StringCursor } from '../parser/string-cursor.js';
import { isInModifierScope } from './modifier-scope.js';

export type BorrowSyntax = {
    exclusive: boolean;
    /** `borrow(x, y)`: what a returned reference may point into; absent when elided */
    from?: string[] | undefined;
};

/** Consumes `borrow [(names)] [readonly]` in front of a type, inside `owned` scopes only. */
export function parseBorrowPrefix(source: StringCursor, context: ParseContext, parser: Parser<any>): BorrowSyntax | undefined
{
    if (!isInModifierScope(parser, 'Owned'))
        return undefined;
    const start = source.offset;
    const match = source.exec(/borrow(?:\s*\(([^)]*)\)\s*|\s+)(readonly\s+)?(?=[A-Za-z_$])/);
    if (!match)
        return undefined;
    context.tokens.push({ start, end: source.offset, type: 'keyword' });
    return { exclusive: !match[2], ...(match[1] === undefined ? {} : { from: match[1].split(',').map(name => name.trim()).filter(name => !!name) }) };
}
