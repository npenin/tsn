/**
 * While Statement Plugin
 * Parses: while condition { ... }
 */


import { asExpression, asFailure, asStatement, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { DoWhileStatement, Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import { augmentResults } from '../../../pipeline/runner.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';

const whileToken = new Token('while');
const doToken = new Token('do');

export class DoWhileStatementPlugin implements ParserWalkerPlugin<Located & DoWhileStatement>
{

    can_walk(node: ExpressionLite | Statement): node is Located & DoWhileStatement
    {
        return 'statementKind' in node && node.statementKind === 'do-while';
    }

    walk(statement: DoWhileStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        augmentResults(context, composer.walk(statement.body, context, composer));
        return augmentResults(context, composer.walk(statement.condition, context, composer));
    }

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
        source.skipWhitespaceAndComments(context.tokens);
        const start = source.getPosition();
        doToken.parse(source);

        source.skipWhitespaceAndComments(context.tokens);

        context.enterMode('statements')

        const body = parser.parse<Statement>(source, context, parser);
        if (!body.success || !body.output)
            return body;

        if (!context.exitMode('statements'))
            return context;

        source.skipWhitespaceAndComments(context.tokens);

        if (!whileToken.parse(source))
            return context.reportUnrecoverableError('expected while after do {} block');

        source.skipWhitespaceAndComments(context.tokens);

        if (!source.read('('))
            return context.reportUnrecoverableError('expected ( after while keyword');
        source.skipWhitespaceAndComments(context.tokens);

        const condition = asExpression(parser.parseExpression(source, context), context);
        if (!condition.success || !condition.output)
            return condition;

        source.skipWhitespaceAndComments(context.tokens);
        if (!source.read(')'))
        {
            return context.reportRecoverableError(`Expected ')'`, source.getPosition());
        }

        source.skipWhitespaceAndComments(context.tokens);

        const statement: Located & DoWhileStatement = {
            statementKind: 'do-while',
            condition: condition.output,
            body: body.output,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
