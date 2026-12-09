
import type { ParserPlugin } from "../../shared/parser-plugin.js";

import { ConstantExpression } from "../expressions/constant-expression.js";
import type { ExpressionLite } from "../expressions/expression.js";
import type { ParseContext, Parser, StringCursor } from "../parser.js";
import type { Located } from "../../shared/extensions.js";

export class Int32Plugin implements ParserPlugin<Located & ConstantExpression<number>>
{
    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'expressions') return false;
        const position = source.offset;
        source.skipWhitespaceAndComments(context.tokens);
        const matches = '0123456789'.includes(source.char ?? 'x');
        source.offset = position;
        return matches;
    }
    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: Located & (ExpressionLite))
    {
        const start = source.getPosition();
        const numStr = source.exec(/(0b([01_]+))|(0x([0-9a-fA-F_]+))|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?/)!;

        context.tokens.push({ start: start.offset, end: source.offset, type: 'number' });
        const loc = { start, end: source.getPosition() };
        let radix = 10;
        let value: number;
        if (numStr[1]?.startsWith('0b'))
        {
            radix = 2;
            value = Number.parseInt(numStr[2]!.replaceAll('_', ''), 2);
        }
        else if (numStr[3]?.startsWith('0x'))
        {
            radix = 16;
            value = Number.parseInt(numStr[4]!.replaceAll('_', ''), 16);
        }
        else
            value = Number(numStr[0].replaceAll('_', ''));
        return context.pass(Object.assign(new ConstantExpression(value), { loc, radix }));
    }
}