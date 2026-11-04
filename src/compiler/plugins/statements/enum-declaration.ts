/**
 * Enum declaration plugin.
 */

import type { ParseContext, Parser, StringCursor } from '../../../parser/parser.js';

import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

export interface EnumDeclaration extends Statement
{
    readonly statementKind: 'enum-declaration';
    readonly name: string;
    readonly members: EnumMember[];
}

export interface EnumMember
{
    readonly name: string;
    readonly value: number | string | undefined;
}

const enumToken = new Token('enum');

export class EnumDeclarationPlugin<TType> implements StatementParserPlugin<Located & EnumDeclaration, TType>
{

    initializeParser(parser: Parser<TType>): void
    {
        enumToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite): boolean
    {
        return (context.currentMode === 'declaration' || context.currentMode === 'exports') && enumToken.can_parse(source, /\s/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        source.skipWhitespaceAndComments(context.tokens);

        const start = source.getPosition();
        if (!enumToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'enum' keyword`, source.getPosition());
        }

        source.skipWhitespaceAndComments(context.tokens);

        // Parse enum name
        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected enum name`, source.getPosition());
        }
        source.skipWhitespaceAndComments(context.tokens);

        // Parse body
        if (!source.read('{'))
        {
            return context.reportRecoverableError(`Expected '{' after enum name`, source.getPosition());
        }

        const members: EnumMember[] = [];
        let nextValue = 0;

        while (!source.eof && source.char !== '}')
        {
            source.skipWhitespaceAndComments(context.tokens);

            if (source.char === '}') break;

            // Parse member name
            const memberName = parser.readIdentifier(source);
            if (!memberName)
            {
                return context.reportRecoverableError(`Expected enum member name`, source.getPosition());
            }
            source.skipWhitespaceAndComments(context.tokens);

            // Check for explicit value
            let value: number | string | undefined;
            if (source.read('='))
            {
                source.skipWhitespaceAndComments(context.tokens);

                // Parse value (number or string)
                if (source.char === '"' || source.char === "'")
                {
                    // String value
                    const quote = source.char;
                    source.offset++;

                    let strValue = '';
                    while (!source.eof && source.char !== quote)
                    {
                        strValue += source.char;
                        source.offset++;
                    }

                    if (source.char !== quote)
                    {
                        return context.reportRecoverableError(`Unterminated string literal`, source.getPosition());
                    }

                    source.offset++;
                    value = strValue;
                }
                else
                {
                    // Numeric value
                    const numMatch = source.exec(/-?\d+/);
                    if (!numMatch)
                    {
                        return context.reportRecoverableError(`Expected numeric value`, source.getPosition());
                    }

                    value = Number.parseInt(numMatch[0]!, 10);
                    nextValue = value + 1;
                }

                source.skipWhitespaceAndComments(context.tokens);
            }
            else
            {
                value = nextValue++;
            }

            members.push({ name: memberName, value });

            // Expect comma or closing brace
            if (source.char === ',')
            {
                source.offset++;
            }

            source.skipWhitespaceAndComments(context.tokens);
        }

        if (!source.read('}'))
        {
            return context.reportRecoverableError(`Expected '}' to close enum body`, source.getPosition());
        }

        const statement: Located & EnumDeclaration = {
            statementKind: 'enum-declaration',
            name,
            members,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
