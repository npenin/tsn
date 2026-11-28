/**
 * Labelled loops and switches: `outer: for (..) ..`.
 * The label is kept on the labelled statement itself, which `break outer` / `continue outer` look for.
 */
import type { ParseContext, Parser, StringCursor } from '../../../parser/parser.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { ParserPlugin } from '../../../shared/parser-plugin.js';

const labelled = /([A-Za-z_$][\w$]*)\s*:\s*(?=(?:for|while|do|switch)(?![\w$]))/;

export class LabelledStatementPlugin<TType> implements ParserPlugin<any, TType>
{
    /** beats the expression statement, which would read the label as an expression */
    precedence = 1;

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        if (context.currentMode !== 'statements')
            return false;
        return !!source.freeze().exec(labelled);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, _previous?: ExpressionLite)
    {
        const label = source.exec(labelled)![1]!;
        const result = parser.parseStatement(source, context, 0);
        if (result.success && result.output)
            (result.output as Statement & { label?: string }).label = label;
        return result;
    }
}
