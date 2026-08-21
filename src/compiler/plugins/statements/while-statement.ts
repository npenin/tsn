/**
 * While Statement Plugin
 * Parses: while condition { ... }
 */


import { asExpression, asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { WhileStatement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

const whileToken = new Token('while');

export class WhileStatementPlugin implements StatementParserPlugin<WhileStatement>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser): void
    {
        whileToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements') return false;
        return whileToken.can_parse(source, /\s|\(/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite)
    {
        source.skipWhitespace();
        const start = source.getPosition();
        whileToken.parse(source);

        source.skipWhitespace();

        const hasParens = source.read('(');
        source.skipWhitespace();

        const condition = asExpression(parser.parseExpression(source, context), context);
        if (!condition.success || !condition.output)
            return condition;

        source.skipWhitespace();
        if (hasParens && !source.read(')'))
        {
            return context.reportRecoverableError(`Expected ')'`, source.getPosition());
        }

        source.skipWhitespace();

        parser.enterMode('statements', context);

        const body = asStatement(parser.parse(source, context, parser), context);
        if (!body.success || !body.output)
            return body;

        if (!parser.exitMode('statements', context))
            return context;

        const statement: Located & WhileStatement = {
            statementKind: 'while',
            condition: condition.output,
            body: body.output,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
