/**
 * Return Statement Plugin
 * Parses: return value;
 */


import { asExpression, asFailure, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { ReturnStatement, Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';

const returnToken = new Token('return');

export class ReturnStatementPlugin implements ParserWalkerPlugin<Located & ReturnStatement>
{

    can_walk(node: ExpressionLite | Statement): node is Located & ReturnStatement
    {
        return 'statementKind' in node && node.statementKind === 'return';
    }

    walk(statement: ReturnStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        if (statement.value)
            return composer.walk(statement.value, context, composer);
        return context;
    }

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
        source.skipWhitespaceAndComments(context.tokens);

        const start = source.getPosition();
        if (!returnToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'return'`, source.getPosition());
        }
        context.tokens.push({ start: start.offset, end: source.offset, type: 'keyword' });

        source.skipWhitespaceAndComments(context.tokens);

        let value;
        if (!parser.tryReadEndOfStatement(source))
        {
            const valueResult = asExpression(parser.parseExpression(source, context, 1), context);
            if (!valueResult.success || !valueResult.output)
                return valueResult;
            value = valueResult.output;
            source.skipWhitespaceAndComments(context.tokens);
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
