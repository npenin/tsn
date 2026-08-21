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

    public registerKeyword<TType>(parser: Parser<TType>): void
    {
        // Register this token and its aliases as reserved keywords
        parser.reservedKeywords.add(this.value);
        if (this.aliases?.length)
            for (const alias of this.aliases)
            {
                parser.reservedKeywords.add(alias);
            }
    }

    /** Convenience boolean check for peeking. */
    can_parse(source: StringCursor, follow?: RegExp): boolean
    {
        return this.peek(source, follow) !== null;
    }

    /** Consume token on the live cursor. */
    parse(source: StringCursor, follow?: RegExp): string
    {
        return consume(source, [this.value, ...this.aliases], follow) as string;
    }
}

const defaultFollow = /[^\w]/;

function consume(source: StringCursor, tokens: string[], follow?: RegExp): string | false
{
    source.skipWhitespace();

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

    return false;
}
