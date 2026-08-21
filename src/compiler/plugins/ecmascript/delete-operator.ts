/**
 * delete operator plugin.
 */
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import { UnaryExpression } from '../../../parser/expressions/unary-expression.js';
import { asExpression, asFailure, type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';

import type { ParserPlugin } from '../../../shared/parser-plugin.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';

const DeleteToken = new Token('delete');

export class DeleteOperatorPlugin<TType> implements ParserPlugin<Located & UnaryExpression, TType>
{
    readonly pluginTypes = ['parser'] as const;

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
        source.skipWhitespace();
        const operand = asExpression(parser.parse(source, context, parser), context);
        if (!operand.success)
            return asFailure(operand);
        return context.pass(Object.assign(new UnaryExpression(operand.output!, DeleteToken.value), { loc: { start, end: source.getPosition() } }));
    }
}
