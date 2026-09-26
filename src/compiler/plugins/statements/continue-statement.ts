/**
 * Continue Statement Plugin
 * Parses: continue;
 */

import type { Parser, StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { ContinueStatement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

const continueToken = new Token('continue');

export class ContinueStatementPlugin implements StatementParserPlugin<Located & ContinueStatement>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser): void
    {
        continueToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements' || !parser) return false;
        return continueToken.can_parse(source, parser.endOfStatement);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: Located & ExpressionLite)
    {
        source.skipWhitespaceAndComments();

        const start = source.getPosition();
        continueToken.parse(source);

        source.skipWhitespaceAndComments();

        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        const statement: Located & ContinueStatement = {
            statementKind: 'continue',
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
