/**
 * typeof operator plugin.
 */
import { UnaryExpression } from '../../../parser/expressions/unary-expression.js';
import { asExpression, asFailure, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';

import type { ParserPlugin } from '../../../shared/parser-plugin.js';
import type { PipelineRunResult } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';

const TypeofToken = new Token('typeof');

export class TypeofOperatorPlugin<TType> implements ParserPlugin<Located & UnaryExpression, TType>
{

    initializeParser(parser: Parser<TType>): void
    {
        TypeofToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        // in code `typeof x` is the registered prefix operator; only the type query form is parsed here
        return context.currentMode === 'type' && TypeofToken.can_parse(source, /\s/g);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>): PipelineRunResult<Located & UnaryExpression>
    {
        const start = source.getPosition();
        TypeofToken.parse(source, /\s/g);
        source.skipWhitespaceAndComments(context.tokens);

        if (context.currentMode === 'type')
        {
            // `typeof x` / `typeof a.b` in a type position: the type of that value, resolved by name when inferred
            let name = parser.readIdentifier(source);
            if (!name)
                return context.reportRecoverableError(`Expected a name after 'typeof'`, source.getPosition());
            while (source.char === '.')
            {
                source.read('.');
                name += `.${parser.readIdentifier(source) ?? ''}`;
            }
            // `typeof xs[number]`: an indexed access on the queried type (approximated: the query itself)
            while (source.char === '[')
            {
                let depth = 0;
                do
                {
                    if (source.char === '[') depth++;
                    else if (source.char === ']') depth--;
                    source.offset++;
                }
                while (depth > 0 && !source.eof);
                name += '[]';
            }
            return context.pass({ kind: 'typeRef', name, typeQuery: true, loc: { start, end: source.getPosition() } } as unknown as Located & UnaryExpression);
        }

        const operand = asExpression(parser.parseExpression(source, context, 50), context);
        if (!operand.success || !operand.output)
            return asFailure(operand);
        // Use unary expression for shape; actual type query handled in emit
        return context.pass(Object.assign(new UnaryExpression(operand.output, TypeofToken.value), { loc: { start, end: source.getPosition() } }));
    }

}
