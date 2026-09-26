
import type { ParserPlugin } from "../../shared/parser-plugin.js";
import type { ParseContext } from "../../pipeline/types.js";
import { ConstantExpression } from "../expressions/constant-expression.js";
import type { ExpressionLite } from "../expressions/expression.js";
import type { Parser, StringCursor } from "../parser.js";
import type { Located } from "../../shared/extensions.js";

export class RegexPlugin implements ParserPlugin<Located & ConstantExpression<RegExp>>
{
    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'expressions') return false;
        if (previous) return false;
        const view = source.freeze()
        view.skipWhitespaceAndComments();
        return view.char === '/';
    }
    parse(source: StringCursor, context: ParseContext, parser: Parser)
    {
        const start = source.getPosition();

        const pattern = source.exec(/\/((?:\\\/|[^\/])+)\/([gimsuy]*)/);
        if (!pattern)
            return context.reportUnrecoverableError(`Expected regex literal`, source.getPosition());
        const regex = new RegExp(pattern[1]!, pattern[2]);
        return context.pass(Object.assign(new ConstantExpression(regex), { loc: { start, end: source.getPosition() } }));
    }
}