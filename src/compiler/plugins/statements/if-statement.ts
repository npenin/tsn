/**
 * If Statement Plugin
 * Parses: if condition { ... } else { ... }
 */


import { asExpression, asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { IfStatement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

const ifToken = new Token('if');
const elseToken = new Token('else');

export class IfStatementPlugin implements StatementParserPlugin<Located & IfStatement>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser): void
    {
        ifToken.registerKeyword(parser);
        elseToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements') return false;

        return ifToken.can_parse(source, /\s|\(/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite)
    {
        source.skipWhitespaceAndComments();
        const start = source.getPosition();

        ifToken.parse(source);

        source.skipWhitespaceAndComments();

        // Condition (optional parens)
        const hasParens = source.read('(');
        source.skipWhitespaceAndComments();

        const condition = asExpression(parser.parseExpression(source, context), context);
        if (!condition.success || !condition.output)
            return asFailure(condition);

        source.skipWhitespaceAndComments();
        if (hasParens && !source.read(')'))
        {
            return context.reportRecoverableError(`Expected ')' but got '${source.char}'`, source.getPosition());
        }

        source.skipWhitespaceAndComments();

        // Then branch
        const thenBranch = asStatement(parser.parseStatement(source, context, 1), context);
        if (!thenBranch.success || !thenBranch.output)
            return asFailure(thenBranch);

        source.skipWhitespaceAndComments();

        // Optional else
        let elseBranch;
        if (source.read('else'))
        {
            source.skipWhitespaceAndComments();
            elseBranch = asStatement(parser.parseStatement(source, context, 1), context);
            if (!elseBranch.success || !elseBranch.output)
                return asFailure(elseBranch);
        }

        const statement: Located & IfStatement = {
            statementKind: 'if',
            condition: condition.output,
            thenBranch: thenBranch.output,
            elseBranch: elseBranch?.output,
            loc: { start: start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
