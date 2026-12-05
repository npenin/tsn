/**
 * Indexer access plugin.
 * Handles indexer syntax: object[index]
 * This is a suffix plugin that matches `[` after an expression.
 */

import type { ParseContext, Parser, StringCursor } from '../parser.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { MemberExpression } from '../expressions/member-expression.js';
import { Token } from '../helpers/token.js';
import type { PostfixPlugin } from '../../shared/parser-plugin.js';
import { describeParsedNode } from '../../shared/parser-plugin.js';
import type { PipelineRunResult } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';

const openBracket = new Token('[');
const closeBracket = new Token(']');

export class IndexerPlugin<TType> implements PostfixPlugin<ExpressionLite, TType>
{
    precedence: number = 100;
    readonly isPostfix = true;

    initializeParser(parser: Parser<TType>): void
    {
        openBracket.registerKeyword(parser);
        closeBracket.registerKeyword(parser);
        parser.registerDelimiterPair(openBracket.value, closeBracket.value, 'delimiter', false);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        if (!previous)
            return false; // Indexer must have a left-hand expression

        if (context.currentMode === 'expressions')
            return false; // Don't parse indexers in statement mode

        // Check if the next token is an open bracket for indexer access
        const view = source.freeze();
        view.skipWhitespaceAndComments(context.tokens);
        return openBracket.can_parse(view);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite): PipelineRunResult<Located & (ExpressionLite)>
    {
        const start = source.getPosition();

        source.skipWhitespaceAndComments(context.tokens);
        openBracket.parse(source); // Consume the operator
        source.skipWhitespaceAndComments(context.tokens);

        // Call parseExpression for Pratt parsing with precedence
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const right = parser.parseExpression(source, context);

        if (previous === undefined || !right.success || !right.output)
            return context.reportUnrecoverableError("Left expression is required for indexers", source.getPosition());

        // Consume the closing bracket
        if (!closeBracket.parse(source))
        {
            return context.reportUnrecoverableError(`Expected ']'`, source.getPosition());
        }

        // Return a member expression with the index as the member
        return context.pass(Object.assign(new MemberExpression(previous as any, right.output as any, false, true), { loc: { start, end: source.getPosition() } }));
    }

    describeMatch(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite): string
    {
        return `matched '${openBracket.value}' after ${describeParsedNode(previous)}: parses indexer access (${openBracket.value}index${closeBracket.value}) in mode '${context.currentMode}'`;
    }
}
