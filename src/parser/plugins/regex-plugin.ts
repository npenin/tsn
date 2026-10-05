
import type { ParserPlugin } from "../../shared/parser-plugin.js";
import type { ParseContext } from "../../pipeline/types.js";
import { ConstantExpression } from "../expressions/constant-expression.js";
import type { ExpressionLite } from "../expressions/expression.js";
import type { Parser, StringCursor } from "../parser.js";
import type { Located } from "../../shared/extensions.js";

export class RegexPlugin implements ParserPlugin<Located & ConstantExpression<RegExp>>
{
    initializeParser(parser: Parser)
    {
        parser.registerDelimiterPair('/', '/', true);
        // parser.registerLexicalMode(/\/(?:\\.|[^/\\])+\/[gimsuy]*/);
    }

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
        if (!source.read('/'))
            return context.reportUnrecoverableError('Cannot parse regex not starting with /');
        const literalStart = source.offset;
        let inCharacterClass = false;

        while (true)
        {
            if (source.char === '\\')
            {
                source.offset += 2;
                continue;
            }
            if (source.char === '[' && !inCharacterClass)
            {
                inCharacterClass = true;
                source.offset++;
                continue;
            }
            if (source.char === ']' && inCharacterClass)
            {
                inCharacterClass = false;
                source.offset++;
                continue;
            }
            if (source.char === '/' && !inCharacterClass)
                break;
            source.offset++;
        }

        const pattern = source.string.slice(literalStart, source.offset);
        if (!source.read('/'))
            return context.reportUnrecoverableError(`Expected regex literal`, source.getPosition());

        const flags = source.exec(/[gimsuy]*/)?.[0] ?? '';
        const regex = new RegExp(pattern, flags);
        return context.pass(Object.assign(new ConstantExpression(regex), { loc: { start, end: source.getPosition() } }));
    }
}
