/**
 * Return Statement Plugin
 * Parses: return value;
 */


import { asExpression, asFailure, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { ReturnStatement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

const returnToken = new Token('return');

export class ReturnStatementPlugin implements StatementParserPlugin<ReturnStatement>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser): void
    {
        returnToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements') return false;
        return returnToken.can_parse(source, /\s|;/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite)
    {
        source.skipWhitespaceAndComments();

        const start = source.getPosition();
        if (!returnToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'return'`, source.getPosition());
        }

        source.skipWhitespaceAndComments();

        let value;
        if (!parser.tryReadEndOfStatement(source))
        {
            const valueResult = asExpression(parser.parseExpression(source, context, 1), context);
            if (!valueResult.success || !valueResult.output)
                return valueResult;
            value = valueResult.output;
            source.skipWhitespaceAndComments();
            parser.tryReadEndOfStatement(source);
        }

        const statement: Located & ReturnStatement = {
            statementKind: 'return',
            value,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
