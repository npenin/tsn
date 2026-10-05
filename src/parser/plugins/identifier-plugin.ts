
import type { ParserPlugin } from "../../shared/parser-plugin.js";
import type { ParseContext } from "../../pipeline/types.js";
import type { ExpressionLite } from "../expressions/expression.js";
import { ParameterExpression } from "../expressions/parameter-expression.js";
import type { Parser, StringCursor } from "../parser.js";
import type { Located } from "../../shared/extensions.js";

export class IdentifierPlugin implements ParserPlugin<Located & ParameterExpression<any>>
{
    readonly pluginTypes = ['parser'] as const;
    readonly precedence = -1;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite, minPrecedence?: number): boolean
    {
        if (context.currentMode !== 'expressions' && context.currentMode !== 'parameter')
            return false;

        if (!parser.identifier) return false;

        if (previous)
            return false;

        return parser.canParseNonKeyword(source, { onlyReserved: minPrecedence !== 0, allowTrailingWhiteSpace: true });
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: Located & (ExpressionLite))
    {
        const start = source.getPosition();
        const id = parser.readIdentifier(source); // we know it's valid because can_parse returned true
        return context.pass(Object.assign(new ParameterExpression(id), { loc: { start, end: source.getPosition() } }));
    }
}