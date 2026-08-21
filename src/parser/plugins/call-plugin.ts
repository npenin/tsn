/**
 * Function call plugin.
 * Handles function call syntax: identifier(...args)
 * This is a suffix plugin that matches `(` after an expression.
 */

import type { Parser, StringCursor } from '../parser.js';
import type { ExpressionLite, StrictExpressions, TypedExpression } from '../expressions/expression.js';
import { CallExpression } from '../expressions/call-expression.js';
import { Token } from '../helpers/token.js';
import { ConstantExpression } from '../expressions/constant-expression.js';
import type { MemberExpression } from '../expressions/member-expression.js';
import type { ParameterExpression } from '../expressions/parameter-expression.js';
import type { PostfixPlugin } from '../../shared/parser-plugin.js';
import type { ParseContext } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';

const openParen = new Token('(');
const closeParen = new Token(')');
const comma = new Token(',');

export class CallPlugin<TType> implements PostfixPlugin<CallExpression<any, any>, TType>
{
    readonly precedence = 100;

    readonly isPostfix = true

    initializeParser(parser: Parser<TType>): void
    {
        openParen.registerKeyword(parser);
        closeParen.registerKeyword(parser);
        comma.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        // Only match in expression mode when we see `(`
        return context.currentMode === 'expressions' && (previous?.type == 'param' || previous?.type == 'member') && openParen.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite)
    {
        if (!previous)
            return context.reportUnrecoverableError(`Function call requires a left operand`, source.getPosition());

        const start = source.getPosition();

        // Consume the opening `(`
        if (!openParen.parse(source))
            return context.reportUnrecoverableError(`Expected '('`, source.getPosition());

        source.skipWhitespace();

        // Parse arguments
        const args: StrictExpressions[] = [];

        // Handle empty argument list
        if (closeParen.can_parse(source))
        {
            closeParen.parse(source);
            const end = source.getPosition();
            if (previous.type == 'member')
                return context.pass(Object.assign(new CallExpression<any, any>(
                    (previous as MemberExpression<any, any, any>).source,
                    (previous as MemberExpression<any, any, any>).member,
                    args,
                    false
                ), { loc: { start, end } }));
            return context.pass(Object.assign(new CallExpression<any, any>(
                null as any,
                previous as TypedExpression<any>,
                args,
                false
            ), { loc: { start, end } }));
        }

        // Parse first argument
        const firstArg = parser.parseExpression(source, context);
        if (firstArg.success && firstArg.output)
        {
            args.push(firstArg.output as Located & (StrictExpressions));
        }

        source.skipWhitespace();

        // Parse remaining arguments
        while (comma.can_parse(source))
        {
            comma.parse(source);
            source.skipWhitespace();

            const arg = parser.parseExpression(source, context);
            if (!arg.success || !arg.output)
                context.reportUnrecoverableError(`Expected argument after ','`, source.getPosition());

            args.push(arg.output as Located & (StrictExpressions));
            source.skipWhitespace();
        }

        // Expect closing `)`
        if (!closeParen.parse(source))
            return context.reportUnrecoverableError(`Expected ')'`, source.getPosition());

        const end = source.getPosition();

        if (previous.type == 'member')
            return context.pass(Object.assign(new CallExpression<any, any>(
                (previous as MemberExpression<any, any, any>).source,
                (previous as MemberExpression<any, any, any>).member,
                args,
                false
            ), { loc: { start, end } }));

        if (previous.type == 'param')
            return context.pass(Object.assign(new CallExpression<any, any>(
                null as any,
                new ConstantExpression((previous as ParameterExpression<any>).name),
                args,
                false
            ), { loc: { start, end } }));
        return context.pass(Object.assign(new CallExpression<any, any>(
            null as any,
            previous as TypedExpression<any>,
            args,
            false
        ), { loc: { start, end } }));
    }

}
