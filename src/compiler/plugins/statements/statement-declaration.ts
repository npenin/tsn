/**
 * Expression statement plugin.
 * Handles standalone expressions as statements (e.g., function calls).
 */


import { asFailure, Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Located } from '../../../shared/extensions.js';

export class StatementDeclarationPlugin implements StatementParserPlugin<Located & Statement>
{
    readonly pluginTypes = ['parser'] as const;
    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite, minPrecedence?: number): boolean
    {
        if (context.currentMode !== 'declaration' || !parser) return false;

        // const identifier = parser.canParseNonKeyword(source);
        // if (identifier && parser.reservedKeywords.has(identifier))
        // {
        //     return false;
        // }

        // Check if this could be an expression statement
        // Don't match on reserved keywords
        return parser.canHandle(source, context, 'statements', previous, minPrecedence);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: Located & ExpressionLite)
    {
        source.skipWhitespaceAndComments();

        // Parse an expression (not a statement)
        const statement = parser.parseStatement(source, context, 0);
        if (!statement.success || !statement.output)
            return asFailure(statement);

        parser.tryReadEndOfStatement(source);
        // return context;

        source.skipWhitespaceAndComments();

        return statement;
    }
}
