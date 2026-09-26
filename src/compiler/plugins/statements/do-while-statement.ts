/**
 * While Statement Plugin
 * Parses: while condition { ... }
 */


import { asExpression, asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { DoWhileStatement, Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

const whileToken = new Token('while');
const doToken = new Token('do');

export class DoWhileStatementPlugin implements StatementParserPlugin<DoWhileStatement>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser): void
    {
        doToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements') return false;
        return doToken.can_parse(source, /\s/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite)
    {
        source.skipWhitespaceAndComments();
        const start = source.getPosition();
        doToken.parse(source);

        source.skipWhitespaceAndComments();

        parser.enterMode('statements', context);

        const body = parser.parse<Statement>(source, context, parser);
        if (!body.success || !body.output)
            return body;

        if (!parser.exitMode('statements', context))
            return context;

        source.skipWhitespaceAndComments();

        if (!whileToken.parse(source))
            return context.reportUnrecoverableError('expected while after do {} block');

        source.skipWhitespaceAndComments();

        if (!source.read('('))
            return context.reportUnrecoverableError('expected ( after while keyword');
        source.skipWhitespaceAndComments();

        const condition = asExpression(parser.parseExpression(source, context), context);
        if (!condition.success || !condition.output)
            return condition;

        source.skipWhitespaceAndComments();
        if (!source.read(')'))
        {
            return context.reportRecoverableError(`Expected ')'`, source.getPosition());
        }

        source.skipWhitespaceAndComments();

        const statement: Located & DoWhileStatement = {
            statementKind: 'do-while',
            condition: condition.output,
            body: body.output,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
