
import type { ParserWalkerPlugin } from "../../shared/parser-plugin.js";
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from "../../pipeline/types.js";
import type { ExpressionLite } from "../expressions/expression.js";
import { ParameterExpression } from "../expressions/parameter-expression.js";
import type { ParseContext, Parser, StringCursor } from "../parser.js";
import type { Located } from "../../shared/extensions.js";
import type { Statement } from "../statements/index.js";
import { BuiltInTypes } from "../../compiler/semantic/plugins/type-inference/_types.js";

export class IdentifierPlugin implements ParserWalkerPlugin<Located & ParameterExpression<any>>
{
    readonly precedence = -1;

    can_walk(node: ExpressionLite | Statement): node is Located & ParameterExpression<any>
    {
        return 'type' in node && node.type === 'param';
    }

    walk(_expression: ParameterExpression<any>, context: PipelineContext<any>, _composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        return context;
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite, minPrecedence?: number): boolean
    {
        if (context.currentMode !== 'expressions' && context.currentMode !== 'parameter' && context.currentMode !== 'exports')
            return false;

        if (!parser.identifier) return false;

        if (previous)
            return false;

        return parser.canParseNonKeyword(source, context.tokens, { onlyReserved: minPrecedence !== 0, allowTrailingWhiteSpace: true });
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: Located & (ExpressionLite))
    {
        const start = source.getPosition();
        const id = parser.readIdentifier(source);
        const builtIn = id ? (BuiltInTypes as Record<string, { tokenType?: (typeof context.tokens)[number]['type'] } | undefined>)[id] : undefined;
        if (!previous && id && builtIn && 'tokenType' in builtIn && builtIn.tokenType)
        {
            context.tokens.push({ start: start.offset, end: source.offset, type: builtIn.tokenType, modifiers: ['readonly'] });
        }
        else
            context.tokens.push({ start: start.offset, end: source.offset, type: 'variable' });

        // `null` is typed and stored like `undefined` (typed storage cannot tell them apart); `isNull` lets a tagged box keep them distinct
        return context.pass(Object.assign(new ParameterExpression(id === 'null' ? 'undefined' : id), { loc: { start, end: source.getPosition() } }, id === 'null' ? { isNull: true } : {}));
    }
}