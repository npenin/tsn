/**
 * Type cast operator plugin.
 * Handles type casting syntax: expression as Type
 */

import { asFailure, type Parser, type StringCursor } from '../parser.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { Token } from '../helpers/token.js';
import { InfixPlugin } from './infix-plugin.js';
import { ExpressionType } from '../expressions/expression-type.js';
import type { ParseContext } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';

const as = 'as';

const asToken = new Token('as');

export class AsExpression<TType = string> implements ExpressionLite
{
    readonly type = ExpressionType.BinaryExpression;
    readonly operator: string = asToken.value;
    constructor(public readonly left: ExpressionLite, public readonly right: TType) { }

}

export class AsOperatorPlugin<TType> extends InfixPlugin<AsExpression<TType>, TType>
{
    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        return context.currentMode === 'expressions' && previous !== undefined && asToken.can_parse(source, /\s/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite))
    {
        const start = source.getPosition();
        if (!previous)
            return context.reportUnrecoverableError(`Type cast 'as' requires a left operand`, start);

        // Consume 'as'
        source.skipWhitespaceAndComments();
        if (!asToken.parse(source))
        {
            return context.reportUnrecoverableError(`Expected 'as' keyword`, start);
        }

        source.skipWhitespaceAndComments();

        // Parse the target type
        const targetType = parser.parseType(source, context);
        if (!targetType.success || !targetType.output)
            return asFailure<AsExpression<TType>>(targetType);

        return context.pass(Object.assign(new AsExpression(previous, targetType.output), { loc: { start, end: source.getPosition() } }));
    }

}
