/**
 * Break Statement Plugin
 * Parses: break;
 */

import type { Parser, StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { BreakStatement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

const _break = new Token('break');

export class BreakStatementPlugin<TType> implements StatementParserPlugin<Located & BreakStatement, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        _break.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite): boolean
    {
        return context.currentMode === 'statements' && _break.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        const start = source.getPosition();
        _break.parse(source);

        source.skipWhitespaceAndComments();

        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        return context.pass({
            statementKind: 'break',
            loc: { start, end: source.getPosition() }
        } as Located & BreakStatement);
    }
}
