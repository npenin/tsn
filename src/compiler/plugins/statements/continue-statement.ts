/**
 * Continue Statement Plugin
 * Parses: continue;
 */

import type { ParseContext, Parser, StringCursor } from '../../../parser/parser.js';
import type { PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { ContinueStatement, Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';

const continueToken = new Token('continue');

export class ContinueStatementPlugin implements ParserWalkerPlugin<Located & ContinueStatement>
{

    can_walk(node: ExpressionLite | Statement): node is Located & ContinueStatement
    {
        return 'statementKind' in node && node.statementKind === 'continue';
    }

    walk(_statement: ContinueStatement, context: PipelineContext<any>): PipelineRunResult<any>
    {
        return context;
    }

    initializeParser(parser: Parser): void
    {
        continueToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements' || !parser) return false;
        return continueToken.can_parse(source, parser.endOfStatement);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: Located & ExpressionLite)
    {
        source.skipWhitespaceAndComments(context.tokens);

        const start = source.getPosition();
        continueToken.parse(source);

        source.skipWhitespaceAndComments(context.tokens);

        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        const statement: Located & ContinueStatement = {
            statementKind: 'continue',
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
