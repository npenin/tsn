/**
 * typeof operator plugin.
 */
import { UnaryExpression } from '../../../parser/expressions/unary-expression.js';
import { asExpression, asFailure, type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';

import type { ParserPlugin } from '../../../shared/parser-plugin.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';

const TypeofToken = new Token('typeof');

export class TypeofOperatorPlugin<TType> implements ParserPlugin<Located & UnaryExpression, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        TypeofToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return (context.currentMode === 'expressions' || context.currentMode === 'type') && TypeofToken.can_parse(source, /\s/g);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>): PipelineRunResult<Located & UnaryExpression>
    {
        const start = source.getPosition();
        TypeofToken.parse(source, /\s/g);
        source.skipWhitespaceAndComments();
        const operand = asExpression(parser.parseExpression(source, context, 50), context);
        if (!operand.success || !operand.output)
            return asFailure(operand);
        // Use unary expression for shape; actual type query handled in emit
        return context.pass(Object.assign(new UnaryExpression(operand.output, TypeofToken.value), { loc: { start, end: source.getPosition() } }));
    }

}
