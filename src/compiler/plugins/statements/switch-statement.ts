/**
 * Switch Statement Plugin
 * Parses: switch expr { case val => stmt, ... default => stmt }
 * Or: switch (expr) { case val: stmt; break; ... default: stmt; }
 */


import { asExpression, asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Statement, SwitchCase, SwitchStatement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

const switchToken = new Token('switch');

export class SwitchStatementPlugin implements StatementParserPlugin<SwitchStatement>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser): void
    {
        switchToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements') return false;
        return switchToken.can_parse(source, /\s|\(/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite)
    {
        source.skipWhitespace();

        const start = source.getPosition();
        switchToken.parse(source);

        source.skipWhitespace();

        // Expression
        const hasParens = source.read('(');
        source.skipWhitespace();

        const expression = asExpression(parser.parseExpression(source, context), context);
        if (!expression.success || !expression.output)
            return expression;

        source.skipWhitespace();
        if (hasParens && !source.read(')'))
            return context.reportRecoverableError(`Expected ')'`, source.getPosition());

        source.skipWhitespace();
        if (!source.read('{'))
            return context.reportRecoverableError(`Expected '{'`, source.getPosition());

        const cases: (Partial<Located> & SwitchCase)[] = [];
        let defaultCase: Statement | undefined;

        source.skipWhitespace();
        while (!source.read('}'))
        {
            if (source.eof)
                return context.reportRecoverableError('Unexpected end of file in switch', source.getPosition());

            source.skipWhitespace();
            const caseStart = source.getPosition();
            if (source.read('default'))
            {
                source.skipWhitespace();
                // Support both '=>' and ':'
                if (!source.read('=>') && !source.read(':'))
                    return context.reportRecoverableError(`Expected '=>' or ':' after default`, source.getPosition());

                source.skipWhitespace();
                const defaultCaseResult = asStatement(parser.parseStatement(source, context), context);
                if (!defaultCaseResult.success || !defaultCaseResult.output)
                    return defaultCaseResult;
                defaultCase = defaultCaseResult.output;
            }
            else if (source.read('case ') || source.read('case('))
            {
                const hasPatternParens = source.string[source.offset - 1] === '(';
                if (hasPatternParens)
                {
                    source.offset--; // Back up to include '('
                }

                source.skipWhitespace();
                const pattern = asExpression(parser.parseExpression(source, context), context);
                if (!pattern.success || !pattern.output)
                    return pattern;

                source.skipWhitespace();
                // Support both '=>' and ':'
                if (!source.read('=>') && !source.read(':'))
                {
                    return context.reportRecoverableError(`Expected '=>' or ':' after case pattern`, source.getPosition());
                }

                source.skipWhitespace();
                const body = asStatement(parser.parseStatement(source, context), context);
                if (!body.success || !body.output)
                    return body;

                cases.push({
                    pattern: pattern.output,
                    body: body.output,
                    loc: { start: caseStart, end: source.getPosition() },
                });
            } else
            {
                return context.reportRecoverableError(`Expected 'case' or 'default' in switch`, source.getPosition());
            }

            source.skipWhitespace();
            // Optional comma between cases
            source.read(',');
            source.skipWhitespace();
        }

        const statement: Located & SwitchStatement = {
            statementKind: 'switch',
            expression: expression.output,
            cases,
            defaultCase,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
