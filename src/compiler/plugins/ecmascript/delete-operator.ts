/**
 * delete operator plugin.
 */
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import { UnaryExpression } from '../../../parser/expressions/unary-expression.js';
import { asExpression, asFailure, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';

import type { ParserPlugin } from '../../../shared/parser-plugin.js';
import type { PipelineRunResult } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';

const DeleteToken = new Token('delete');

export class DeleteOperatorPlugin<TType> implements ParserPlugin<Located & UnaryExpression, TType>
{

    initializeParser(parser: Parser<TType>): void
    {
        DeleteToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return context.currentMode === 'statements' && DeleteToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>): PipelineRunResult<Located & UnaryExpression>
    {
        const start = source.getPosition();
        DeleteToken.parse(source, /[\s(]/);
        source.skipWhitespaceAndComments(context.tokens);
        const operand = parser.parseExpression(source, context, 0);
        if (!operand.success)
            return asFailure(operand);
        parser.tryReadEndOfStatement(source);
        // `delete o.x;` is a statement (its boolean result is not used)
        const loc = { start, end: source.getPosition() };
        const expression = Object.assign(new UnaryExpression(operand.output!, DeleteToken.value), { loc });
        return context.pass({ statementKind: 'expression', expression, loc } as unknown as Located & UnaryExpression);
    }
}
