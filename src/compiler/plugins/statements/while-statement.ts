/**
 * While Statement Plugin
 * Parses: while condition { ... }
 */


import { asExpression, asFailure, asStatement, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { WhileStatement, Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import { augmentResults } from '../../../pipeline/runner.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';

const whileToken = new Token('while');

export class WhileStatementPlugin implements ParserWalkerPlugin<Located & WhileStatement>
{

    can_walk(node: ExpressionLite | Statement): node is Located & WhileStatement
    {
        return 'statementKind' in node && node.statementKind === 'while';
    }

    walk(statement: WhileStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        augmentResults(context, composer.walk(statement.condition, context, composer));
        return augmentResults(context, composer.walk(statement.body, context, composer));
    }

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
        source.skipWhitespaceAndComments(context.tokens);
        const start = source.getPosition();
        whileToken.parse(source);

        source.skipWhitespaceAndComments(context.tokens);

        const hasParens = source.read('(');
        source.skipWhitespaceAndComments(context.tokens);

        const condition = asExpression(parser.parseExpression(source, context), context);
        if (!condition.success || !condition.output)
            return condition;

        source.skipWhitespaceAndComments(context.tokens);
        if (hasParens && !source.read(')'))
        {
            return context.reportRecoverableError(`Expected ')'`, source.getPosition());
        }

        source.skipWhitespaceAndComments(context.tokens);

        const body = parser.parseStatement(source, context, 1);
        if (!body.success || !body.output)
            return body;

        const statement: Located & WhileStatement = {
            statementKind: 'while',
            condition: condition.output,
            body: body.output,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
