/**
 * Try Statement Plugin
 * Parses: try { ... } catch (e) { ... } finally { ... }   (catch binding and either clause optional)
 */

import { asFailure, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { BlockStatement, Statement, TryStatement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import { augmentResults } from '../../../pipeline/runner.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';

const tryToken = new Token('try');
const catchToken = new Token('catch');
const finallyToken = new Token('finally');

export class TryStatementPlugin implements ParserWalkerPlugin<Located & TryStatement>
{
    can_walk(node: ExpressionLite | Statement): node is Located & TryStatement
    {
        return 'statementKind' in node && node.statementKind === 'try';
    }

    walk(statement: TryStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        augmentResults(context, composer.walk(statement.body, context, composer));
        if (statement.catchBody)
            augmentResults(context, composer.walk(statement.catchBody, context, composer));
        if (statement.finallyBody)
            augmentResults(context, composer.walk(statement.finallyBody, context, composer));
        return context;
    }

    initializeParser(parser: Parser): void
    {
        tryToken.registerKeyword(parser);
        catchToken.registerKeyword(parser);
        finallyToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        if (context.currentMode !== 'statements')
            return false;
        return tryToken.can_parse(source, /\s|\{/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser)
    {
        source.skipWhitespaceAndComments(context.tokens);
        const start = source.getPosition();
        tryToken.parse(source);
        source.skipWhitespaceAndComments(context.tokens);

        const body = parser.parseStatement(source, context, 1);
        if (!body.success || !body.output)
            return asFailure(body);

        let catchVariable: string | undefined;
        let catchBody: Statement | undefined;
        let finallyBody: Statement | undefined;

        source.skipWhitespaceAndComments(context.tokens);
        if (catchToken.can_parse(source, /\s|\(|\{/))
        {
            catchToken.parse(source);
            source.skipWhitespaceAndComments(context.tokens);
            if (source.read('('))
            {
                source.skipWhitespaceAndComments(context.tokens);
                catchVariable = parser.readIdentifier(source);
                source.skipWhitespaceAndComments(context.tokens);
                // an optional `: unknown` annotation is accepted and ignored
                if (source.read(':'))
                {
                    source.skipWhitespaceAndComments(context.tokens);
                    const annotation = parser.parseType(source, context);
                    if (!annotation.success)
                        return asFailure(annotation);
                    source.skipWhitespaceAndComments(context.tokens);
                }
                if (!source.read(')'))
                    return context.reportRecoverableError(`Expected ')' after the catch variable`, source.getPosition());
                source.skipWhitespaceAndComments(context.tokens);
            }
            const handler = parser.parseStatement(source, context, 1);
            if (!handler.success || !handler.output)
                return asFailure(handler);
            catchBody = handler.output;
            source.skipWhitespaceAndComments(context.tokens);
        }

        if (finallyToken.can_parse(source, /\s|\{/))
        {
            finallyToken.parse(source);
            source.skipWhitespaceAndComments(context.tokens);
            const cleanup = parser.parseStatement(source, context, 1);
            if (!cleanup.success || !cleanup.output)
                return asFailure(cleanup);
            finallyBody = cleanup.output;
        }

        if (!catchBody && !finallyBody)
            return context.reportRecoverableError(`'try' needs a 'catch' or a 'finally' clause`, source.getPosition());

        const statement = {
            statementKind: 'try',
            body: body.output as BlockStatement,
            catchVariable,
            catchBody: catchBody as BlockStatement | undefined,
            finallyBody: finallyBody as BlockStatement | undefined,
            loc: { start, end: source.getPosition() },
        } as Located & TryStatement;
        return context.pass(statement);
    }
}
