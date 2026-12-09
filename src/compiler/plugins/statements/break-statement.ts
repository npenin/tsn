/**
 * Break Statement Plugin
 * Parses: break;
 */

import type { ParseContext, Parser, StringCursor } from '../../../parser/parser.js';
import type { PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { BreakStatement, Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';

const _break = new Token('break');

export class BreakStatementPlugin<TType> implements ParserWalkerPlugin<Located & BreakStatement, TType>
{

    can_walk(node: ExpressionLite | Statement): node is Located & BreakStatement
    {
        return 'statementKind' in node && node.statementKind === 'break';
    }

    walk(_statement: BreakStatement, context: PipelineContext<any>): PipelineRunResult<any>
    {
        return context;
    }

    initializeParser(parser: Parser<TType>): void
    {
        _break.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite): boolean
    {
        return context.currentMode === 'statements' && _break.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        const start = source.getPosition();
        _break.parse(source);

        // the label has to be on the same line, or the next statement would be taken for it
        const label = source.exec(/[ \t]*([A-Za-z_$][\w$]*)/)?.[1];
        source.skipWhitespaceAndComments(context.tokens);

        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        return context.pass({
            statementKind: 'break',
            ...(label ? { label } : {}),
            loc: { start, end: source.getPosition() }
        } as Located & BreakStatement);
    }
}
