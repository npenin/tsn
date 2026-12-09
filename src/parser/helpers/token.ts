'use native';

import { StringCursor } from '../string-cursor.js';


export class Token
{
    constructor(public readonly value: string, public readonly aliases: string[] = [])
    {
    }

    /** Peek token using a frozen cursor; returns advanced view or null without mutating source. */
    peek(source: StringCursor, follow?: RegExp): StringCursor | null
    {
        // (most tokens tried at a position do not even start there: no copy of the cursor for those)
        if (this.aliases.length === 0 && this.value.length > 0 && !startsWithFirstOf(source, this.value))
            return null;
        const view = source.freeze();
        if (this.aliases.length === 0)
            return consumeOne(view, this.value, follow) !== undefined ? view : null;
        if (consume(view, [this.value, ...this.aliases], follow))
        {
            return view;
        }
        return null;
    }

    // (`parser` is a plain `Parser`, read by name: this class holds no import of it)
    public registerKeyword(parser: any, nonReserved?: boolean): void
    {
        // Register this token and its aliases as reserved keywords
        if (nonReserved)
            parser.nonReservedKeywords.add(this.value);
        else
            parser.reservedKeywords.add(this.value);
        if (this.aliases?.length)
            for (const alias of this.aliases)
            {
                if (nonReserved)
                    parser.nonReservedKeywords.add(alias);
                else
                    parser.reservedKeywords.add(alias);
            }
    }

    /** Convenience boolean check for peeking. */
    can_parse(source: StringCursor, follow?: RegExp): boolean
    {
        if (this.aliases.length === 0 && this.value.length === 1 && !follow)
            return startsWithFirstOf(source, this.value);
        return this.peek(source, follow) !== null;
    }

    /** Consume token on the live cursor. */
    parse(source: StringCursor, follow?: RegExp): string | undefined
    {
        if (this.aliases.length === 0)
        {
            const startOffset = source.offset;
            if (source.read(this.value))
            {
                if (!follow || source.exec(follow))
                    return this.value;
                // the keyword is only the start of a longer name (`staticTarget`): leave the cursor where it was
                source.offset = startOffset;
            }
            return undefined;
        }
        return consume(source, [this.value, ...this.aliases], follow);
    }

    /** Consume token on the live cursor. */
    parseUntil(source: StringCursor, follow?: RegExp): string
    {
        if (this.aliases.length)
            throw new Error('Cannot parse with aliases');

        let tokenOffset = 0;
        const start = source.offset;
        do
        {
            if (source.char == this.value[tokenOffset])
            {
                tokenOffset++;
                source.offset++;
                if (tokenOffset == this.value.length)
                    break;
            }
            else
            {
                tokenOffset = 0;
                source.offset++;
            }
        }
        while (true);

        return source.string.substring(start, source.offset - this.value.length);
    }
}

const defaultFollow = /[^\w]/;

/** is the character at the cursor the first one of `token`? (compared as numbers: `source.char` would build a text of one character) */
function startsWithFirstOf(source: StringCursor, token: string): boolean
{
    return source.offset < source.string.length && source.string.codePointAt(source.offset) === token.codePointAt(0);
}

/** `consume` of one token (no list is built for it) */
function consumeOne(source: StringCursor, token: string, follow?: RegExp): string | undefined
{
    const startOffset = source.offset;
    if (!source.read(token))
        return undefined;
    if (!follow && !defaultFollow.test(token.at(-1)!))
        follow = defaultFollow;
    if (follow)
    {
        if (!source.exec(follow))
        {
            source.offset = startOffset;
            return undefined;
        }
        source.offset = startOffset + token.length;
    }
    return token;
}

function consume(source: StringCursor, tokens: string[], follow?: RegExp): string | undefined
{
    // source.skipWhitespaceAndComments(context.tokens);

    for (const token of tokens)
    {
        const startOffset = source.offset;

        if (source.read(token))
        {
            if (!follow && !defaultFollow.test(token.at(-1)!))
            {
                follow = defaultFollow;
            }

            if (follow)
            {
                if (!source.exec(follow))
                {
                    source.offset = startOffset;
                    continue;
                }
                source.offset = startOffset + token.length;
            }

            return token;
        }
    }

    return undefined;
}
