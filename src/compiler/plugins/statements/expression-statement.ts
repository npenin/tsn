/**
 * Expression statement plugin.
 * Handles standalone expressions as statements (e.g., function calls).
 */


import { asExpression, asFailure, Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { ExpressionStatement } from '../../../parser/statements/index.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Located } from '../../../shared/extensions.js';

export class ExpressionStatementPlugin implements StatementParserPlugin<Located & ExpressionStatement>
{
    readonly pluginTypes = ['parser'] as const;
    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite, minPrecedence?: number): boolean
    {
        if (context.currentMode !== 'statements' || !parser) return false;

        // const identifier = parser.canParseNonKeyword(source);
        // if (identifier && parser.reservedKeywords.has(identifier))
        // {
        //     return false;
        // }

        // Check if this could be an expression statement
        // Don't match on reserved keywords
        return parser.canHandle(source, context, 'expressions', previous, minPrecedence);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: Located & ExpressionLite)
    {
        source.skipWhitespaceAndComments();

        // Parse an expression (not a statement)
        const expression = asExpression(parser.parseExpression(source, context), context);
        if (!expression.success || !expression.output)
            return asFailure(expression);

        parser.tryReadEndOfStatement(source);
        // return context;

        source.skipWhitespaceAndComments();

        const statement: Located & ExpressionStatement = {
            statementKind: 'expression',
            expression: expression.output,
            loc: { start: expression.output.loc.start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
