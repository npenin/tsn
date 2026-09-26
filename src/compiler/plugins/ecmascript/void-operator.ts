/**
 * void operator plugin.
 */
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import { UnaryExpression } from '../../../parser/expressions/unary-expression.js';
import { asExpression, asFailure, type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';

import type { ParserPlugin } from '../../../shared/parser-plugin.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';

export const VoidToken = new Token('void');

export class VoidOperatorPlugin<TType> implements ParserPlugin<Located & UnaryExpression, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        VoidToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        return context.currentMode === 'expressions' && !previous && VoidToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): PipelineRunResult<Located & UnaryExpression>
    {
        const start = source.getPosition();
        VoidToken.parse(source);
        source.skipWhitespaceAndComments();
        const operand = asExpression(parser.parseExpression(source, context), context);
        if (!operand.success || !operand.output)
            return asFailure(operand);
        return context.pass(Object.assign(new UnaryExpression(operand.output, VoidToken.value), { loc: { start, end: source.getPosition() } }));
    }

}
