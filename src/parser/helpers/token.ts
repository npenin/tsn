import type { ExpressionLite } from '../expressions/expression.js';
import type { StringCursor, Parser } from '../parser.js';
import type { Statement } from '../statements/index.js';


export class Token
{
    constructor(public readonly value: string, public readonly aliases: string[] = [])
    {
    }

    /** Peek token using a frozen cursor; returns advanced view or null without mutating source. */
    peek(source: StringCursor, follow?: RegExp): StringCursor | null
    {
        const view = source.freeze();
        if (consume(view, [this.value, ...this.aliases], follow))
        {
            return view;
        }
        return null;
    }

    public registerKeyword<TType>(parser: Parser<TType>, nonReserved?: boolean): void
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
            return source.char === this.value;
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
