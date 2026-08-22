/**
 * Member access plugin.
 * Handles member access syntax: object.property
 * This is a suffix plugin that matches `.` after an expression.
 */

import type { Parser, StringCursor } from '../parser.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { MemberExpression } from '../expressions/member-expression.js';
import { Token } from '../helpers/token.js';
import type { PostfixPlugin } from '../../shared/parser-plugin.js';
import { ConstantExpression } from '../expressions/constant-expression.js';
import type { ParseContext, PipelineRunResult } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';


const dot = new Token('.');

export class MemberPlugin<TType> implements PostfixPlugin<MemberExpression<any, any, any>, TType>
{
    readonly isPostfix = true;

    initializeParser(parser: Parser<TType>): void
    {
        dot.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite, minPrecedence?: number): boolean
    {
        // Only match in expression mode when we see `.`
        // High precedence - member access binds tightly, so it beats any minPrecedence
        return context.currentMode === 'expressions' && previous !== undefined && dot.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite, minPrecedence?: number): PipelineRunResult<Located & MemberExpression<any, any, any>>
    {
        if (!previous)
        {
            return context.reportUnrecoverableError(`Member access requires a left operand`, source.getPosition());
        }

        const start = source.getPosition();
        // Consume the dot
        if (!dot.parse(source))
        {
            return context.reportUnrecoverableError(`Expected '.'`, source.getPosition());
        }

        source.skipWhitespace();

        const memberStart = source.getPosition();
        // Read the member name
        const memberName = parser.readIdentifier(source);
        if (!memberName)
        {
            return context.reportUnrecoverableError(`Expected member name after '.'`, source.getPosition());
        }

        // Create a constant expression for the member name
        const memberExpr = Object.assign(new ConstantExpression(memberName), { loc: { start: memberStart, end: source.getPosition() } });

        // Return a member expression
        return context.pass(Object.assign(new MemberExpression<any, any, any>(previous as any, memberExpr as any, false), { loc: { start, end: source.getPosition() } }));
    }

}
