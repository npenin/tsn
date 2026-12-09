/**
 * Member access plugin.
 * Handles member access syntax: object.property
 * This is a suffix plugin that matches `.` after an expression.
 */

import type { ParseContext, Parser, StringCursor } from '../parser.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { MemberExpression } from '../expressions/member-expression.js';
import { Token } from '../helpers/token.js';
import type { ParserPlugin } from '../../shared/parser-plugin.js';
import { describeParsedNode } from '../../shared/parser-plugin.js';
import { ConstantExpression } from '../expressions/constant-expression.js';

import { readMemberName } from '../../compiler/plugins/statements/class-member-utils.js';
import type { Located } from '../../shared/extensions.js';


const dot = new Token('.');

export class MemberPlugin implements ParserPlugin<Located & MemberExpression<any, any, any>>
{
    /** High precedence - member access binds tightly */
    readonly precedence = 100;

    readonly isPostfix = true

    initializeParser(parser: Parser): void
    {
        dot.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite, minPrecedence?: number): boolean
    {
        // the operand of an operator that binds as tightly as `.` (`a?.b.c` is `(a?.b).c`) is not extended by it
        if ((minPrecedence ?? 0) >= this.precedence)
            return false;
        // Only match in expression mode when we see `.`
        return (context.currentMode === 'expressions' || context.currentMode === 'type') && previous !== undefined && dot.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: Located & (ExpressionLite))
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
        context.tokens.push({ start: start.offset, end: source.offset, type: 'operator' });

        source.skipWhitespaceAndComments(context.tokens);

        const memberStart = source.getPosition();
        // Read the member name
        const memberName = readMemberName(parser, source);
        if (!memberName)
        {
            return context.reportUnrecoverableError(`Expected member name after '.'`, source.getPosition());
        }

        // `Enum.Member` / `ns.Type` in a type position is a qualified type name
        const base = previous as unknown as { kind?: string; name?: string };
        if (context.currentMode === 'type' && base.kind === 'typeRef' && typeof base.name === 'string')
            return context.pass({ ...(previous as object), name: `${base.name}.${memberName}`, loc: { start, end: source.getPosition() } } as unknown as Located & MemberExpression<any, any, any>);

        // Create a constant expression for the member name
        const memberExpr = Object.assign(new ConstantExpression(memberName), { loc: { start: memberStart, end: source.getPosition() } });

        // Return a member expression
        return context.pass(Object.assign(new MemberExpression<any, any, any>(previous as any, memberExpr as any, false), { loc: { start, end: source.getPosition() } }));
    }

    describeMatch(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): string
    {
        return `matched '${dot.value}' after ${describeParsedNode(previous)}: parses member access (${dot.value}name) in mode '${context.currentMode}'`;
    }

}
