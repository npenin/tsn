/**
 * Ternary Conditional Operator Plugin
 * Handles: condition ? trueValue : falseValue
 * This is a postfix plugin that matches `?` after an expression.
 */

import { asFailure, type Parser, type StringCursor } from '../parser.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { TernaryExpression } from '../expressions/ternary-expression.js';
import { TernaryOperator } from '../expressions/ternary-operator.js';
import { Token } from '../helpers/token.js';
import type { PostfixPlugin } from '../../shared/parser-plugin.js';
import type { ParseContext } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';
import { augmentResults } from '../../pipeline/index.js';

const questionMark = new Token('?');
const colon = new Token(':');

export class TernaryPlugin<TType = string> implements PostfixPlugin<TernaryExpression<any>, TType>
{
    readonly pluginTypes = ['parser'] as const;
    /** Low precedence - ternary is right-associative and has very low precedence */
    readonly precedence = 1;

    readonly isPostfix = true;

    initializeParser(parser: Parser<TType>): void
    {
        questionMark.registerKeyword(parser);
        colon.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite), minPrecedence: number = 0): boolean
    {
        // Only match in expression mode when we see `?` and have a previous expression
        return context.currentMode === 'expressions' && previous !== undefined && this.precedence > minPrecedence && questionMark.can_parse(source, /(?!\?)/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite))
    {
        if (!previous)
        {
            throw new Error(`Ternary operator requires a condition`);
        }

        // Consume the `?`
        if (!questionMark.parse(source))
        {
            throw new Error(`Expected '?'`);
        }

        source.skipWhitespace();

        // Parse the true branch expression with higher binding power to avoid consuming the `:` 
        // We use precedence 0 to ensure we stop at `:`
        const trueExpr = parser.parseExpression(source, context, 0);
        if (!trueExpr.success || !trueExpr.output)
        {
            return asFailure(augmentResults(context, trueExpr));
        }

        source.skipWhitespace();

        // Expect `:` separator
        if (!colon.parse(source))
        {
            throw new Error(`Expected ':' after true branch of ternary`);
        }

        source.skipWhitespace();

        // Parse the false branch expression with low binding power for right-associativity
        const falseExpr = parser.parseExpression(source, context, 0);
        if (!falseExpr.success || !falseExpr.output)
        {
            throw new Error(`Expected expression after ':'`);
        }

        // Create the ternary expression
        return context.pass(Object.assign(new TernaryExpression<Located & (ExpressionLite)>(
            previous,
            TernaryOperator.Question,
            trueExpr.output as any,
            falseExpr.output as any
        ), { loc: { start: previous.loc.start, end: falseExpr.output.loc.end } }));
    }
}
