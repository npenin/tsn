/**
 * Switch Statement Plugin
 * Parses: switch expr { case val => stmt, ... default => stmt }
 * Or: switch (expr) { case val: stmt; break; ... default: stmt; }
 */


import { asExpression, asFailure, asStatement, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { BlockStatement, Statement, SwitchCase, SwitchStatement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located, MaybeLocated } from '../../../shared/extensions.js';
import { augmentResults } from '../../../pipeline/runner.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';

const switchToken = new Token('switch');
const caseToken = new Token('case');
const defaultToken = new Token('default');

export class SwitchStatementPlugin implements ParserWalkerPlugin<Located & SwitchStatement>
{

    can_walk(node: ExpressionLite | Statement): node is Located & SwitchStatement
    {
        return 'statementKind' in node && node.statementKind === 'switch';
    }

    walk(statement: SwitchStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        augmentResults(context, composer.walk(statement.expression, context, composer));
        for (const caseClause of statement.cases)
        {
            if (caseClause.pattern)
                augmentResults(context, composer.walk(caseClause.pattern, context, composer));
            for (const child of caseClause.body)
                augmentResults(context, composer.walk(child, context, composer));
        }
        for (const child of statement.defaultCase ?? [])
            augmentResults(context, composer.walk(child, context, composer));
        return context;
    }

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
        source.skipWhitespaceAndComments(context.tokens);

        const start = source.getPosition();
        switchToken.parse(source);

        source.skipWhitespaceAndComments(context.tokens);

        // Expression
        const hasParens = source.read('(');
        source.skipWhitespaceAndComments(context.tokens);

        const expression = asExpression(parser.parseExpression(source, context, 1), context);
        if (!expression.success || !expression.output)
            return expression;

        source.skipWhitespaceAndComments(context.tokens);
        if (hasParens && !source.read(')'))
            return context.reportRecoverableError(`Expected ')'`, source.getPosition());

        source.skipWhitespaceAndComments(context.tokens);
        if (!source.read('{'))
            return context.reportRecoverableError(`Expected '{'`, source.getPosition());

        const cases: (MaybeLocated & SwitchCase)[] = [];
        let defaultCase: Statement[] | undefined;

        source.skipWhitespaceAndComments(context.tokens);
        while (!source.read('}'))
        {
            if (source.eof)
                return context.reportRecoverableError('Unexpected end of file in switch', source.getPosition());

            source.skipWhitespaceAndComments(context.tokens);
            const caseStart = source.getPosition();
            if (defaultToken.parse(source))
            {
                source.skipWhitespaceAndComments(context.tokens);
                // Support both '=>' and ':'
                if (!source.read('=>') && !source.read(':'))
                    return context.reportRecoverableError(`Expected '=>' or ':' after default`, source.getPosition());

                source.skipWhitespaceAndComments(context.tokens);
                const body: Statement[] = [];
                do
                {
                    if (caseToken.can_parse(source) || defaultToken.can_parse(source) || source.char === '}')
                        break;
                    const stmt = parser.parseStatement(source, context, 1);
                    if (!stmt.success)
                        break;
                    body.push(stmt.output!);
                    source.skipWhitespaceAndComments(context.tokens);
                }
                while (true);
                defaultCase = body;
            }
            else if (caseToken.parse(source))
            {
                source.skipWhitespaceAndComments(context.tokens);
                const pattern = asExpression(parser.parseExpression(source, context), context);
                if (!pattern.success || !pattern.output)
                    return pattern;

                source.skipWhitespaceAndComments(context.tokens);
                // Support both '=>' and ':'
                const arrow = !!source.read('=>');
                if (!arrow && !source.read(':'))
                {
                    return context.reportRecoverableError(`Expected '=>' or ':' after case pattern`, source.getPosition());
                }

                source.skipWhitespaceAndComments(context.tokens);
                const body: Statement[] = [];
                do
                {
                    if (caseToken.can_parse(source) || defaultToken.can_parse(source) || source.char === '}')
                        break;
                    const stmt = parser.parseStatement(source, context, 1);
                    if (!stmt.success)
                        break;
                    body.push(stmt.output!);
                    source.skipWhitespaceAndComments(context.tokens);
                }
                while (true);
                cases.push({
                    pattern: pattern.output,
                    body,
                    arrow,
                    loc: { start: caseStart, end: source.getPosition() },
                });
            } else
            {
                return context.reportRecoverableError(`Expected 'case' or 'default' in switch`, source.getPosition());
            }

            source.skipWhitespaceAndComments(context.tokens);
            // Optional comma between cases
            // source.read(',');
            // source.skipWhitespace();
        }

        source.skipWhitespaceAndComments(context.tokens);

        // if (!source.read('}'))
        // return context.reportRecoverableError('Expected } to complete the switch statement');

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
