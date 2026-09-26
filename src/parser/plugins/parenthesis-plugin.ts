import { Token } from "../helpers/token.js";
import { BlockExpressionPlugin } from "../helpers/block-plugin.js";
import type { ParserPlugin } from "../../shared/parser-plugin.js";
import type { Parser, StringCursor } from "../parser.js";
import { augmentResults, type ParseContext, type PipelineRunResult } from "../../pipeline/index.js";
import type { SourcePosition, SourceSpan } from "../types.js";
import type { ExpressionLite } from "../expressions/expression.js";
import type { Located } from "../../shared/extensions.js";
import { lambdaToken } from "../../compiler/plugins/ecmascript/lambda.js";
import { colonToken } from "./json-plugin.js";

/**
 * Parenthesis expression plugin
 * Parses: ( expression )
 */
export class ParenthesisPlugin extends BlockExpressionPlugin implements ParserPlugin
{
    constructor()
    {
        super(new Token('('), new Token(')'), { contextMode: 'expressions', readMode: 'expressions' });
    }

    private cache?: { loc: SourceSpan, result: PipelineRunResult<Located & ExpressionLite> } | undefined;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite | undefined)
    {
        if (context.currentMode !== 'expressions')
            return false;
        if (previous)
            return false;
        const view = source.freeze();
        const result = super.parse(view, context.clone(), parser);

        view.skipWhitespaceAndComments();
        if (lambdaToken.can_parse(view) || colonToken.can_parse(view))
        {
            this.cache = undefined;
            return false;
        }
        if (result.success)
            this.cache = { loc: { start: source.getPosition(), end: view.getPosition() }, result };
        else
            this.cache = undefined;
        return result.success;
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser)
    {
        const start = source.getPosition();
        if (start.source === this.cache?.loc.start.source && start.offset === this.cache?.loc.start.offset)
        {
            source.offset = this.cache.loc.end.offset;
            augmentResults(context, this.cache.result);
            return context.pass(this.cache.result.output!);
        }
        // console.warn('Not going through cache ???');
        // debugger;
        return super.parse(source, context, parser);
    }
}

/**
 * Parenthesis expression plugin
 * Parses: ( expression )
 */
export class TypeParenthesisPlugin extends BlockExpressionPlugin implements ParserPlugin
{
    constructor()
    {
        super(new Token('('), new Token(')'), { contextMode: 'type', readMode: 'expressions' });
    }

    private cache?: { loc: SourceSpan, result: PipelineRunResult<Located & ExpressionLite> } | undefined;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite | undefined)
    {
        if (context.currentMode !== 'type')
            return false;
        if (previous)
            return false;
        const view = source.freeze();
        const result = super.parse(view, context.clone(), parser);

        view.skipWhitespaceAndComments();
        if (lambdaToken.can_parse(view) || colonToken.can_parse(view))
        {
            this.cache = undefined;
            return false;
        }
        if (result.success)
            this.cache = { loc: { start: source.getPosition(), end: view.getPosition() }, result };
        else
            this.cache = undefined;
        return result.success;
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser)
    {
        const start = source.getPosition();
        if (start.source === this.cache?.loc.start.source && start.offset === this.cache?.loc.start.offset)
        {
            source.offset = this.cache.loc.end.offset;
            augmentResults(context, this.cache.result);
            return context.pass(this.cache.result.output!);
        }
        // console.warn('Not going through cache ???');
        // debugger;
        return super.parse(source, context, parser);
    }
}
