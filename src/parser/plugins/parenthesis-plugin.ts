import { Token } from "../helpers/token.js";
import { BlockExpressionPlugin } from "../helpers/block-plugin.js";
import type { ParserPlugin } from "../../shared/parser-plugin.js";
import type { ParseContext, Parser, StringCursor } from "../parser.js";
import { augmentResults } from "../../pipeline/index.js";
import type { SourcePosition, SourceSpan } from "../types.js";
import type { ExpressionLite } from "../expressions/expression.js";
import type { Located } from "../../shared/extensions.js";
import { lambdaToken } from "../../compiler/plugins/ecmascript/lambda.js";
import { colonToken } from '../helpers/punctuation.js';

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

    // private cache?: { loc: SourceSpan, result: PipelineRunResult<Located & ExpressionLite> } | undefined;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite | undefined)
    {
        if (context.currentMode !== 'expressions')
            return false;
        if (previous)
            return false;
        const view = source.freeze();
        if (context.currentMode !== this.mode.contextMode)
            return false;
        if (!this.startToken.parse(view))
            return false;
        // if (!super.can_parse(source, context, parser, previous))
        //     return false

        // const match = this.getMatches(source.source, source.offset, context.currentMode);
        // if (match)
        //     return match.node?.success;

        // const view = source.freeze();
        if (!parser.fastForwardToClosingPair(view, this.endToken.value))
            return false;

        this.endToken.parse(view);
        view.skipWhitespaceAndComments(context.tokens);
        // const result = super.parse(view, context.clone(), parser);

        // view.skipWhitespaceAndComments(context.tokens);
        // if (!result.success || lambdaToken.can_parse(view))// || colonToken.can_parse(view))
        // {
        //     this.addToCache(source.source, source.offset, context.currentMode, {
        //         loc: { start: source.getPosition(), end: view.getPosition() },
        //         node: {
        //             success: false,
        //             canContinue: false,
        //             diagnostics: [],
        //             executedPhases: context.executedPhases
        //         }
        //     });
        //     return false;
        // }
        if (colonToken.parse(view))
        {
            view.skipWhitespaceAndComments(context.tokens);
            const type = parser.parseType(view, context.clone(), 0);
            if (type.success && lambdaToken.can_parse(view))
            {
                this.addToCache(source.source, source.offset, context.currentMode, {
                    loc: { start: source.getPosition(), end: view.getPosition() },
                    node: {
                        success: false,
                        canContinue: false,
                        diagnostics: [],
                        executedPhases: context.executedPhases
                    }
                });
                return false;
            }
        }

        // this.addToCache(source.source, source.offset, context.currentMode, { loc: { start: source.getPosition(), end: view.getPosition() }, node: result });

        return !lambdaToken.can_parse(view);
    }

    // parse(source: StringCursor, context: ParseContext, parser: Parser)
    // {
    //     // const start = source.getPosition();
    //     const match = this.getMatches(source.source, source.offset, context.currentMode);
    //     if (match)
    //     {
    //         source.offset = match.loc.end.offset;
    //         augmentResults(context, match.node);
    //         return context.pass(match.node.output!);
    //     }
    //     console.warn('Not going through cache ???');
    //     // debugger;
    //     return super.parse(source, context, parser);
    // }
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

    // private cache?: { loc: SourceSpan, result: PipelineRunResult<Located & ExpressionLite> } | undefined;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite | undefined)
    {
        if (context.currentMode !== 'type')
            return false;
        if (previous)
            return false;
        const view = source.freeze();
        const result = super.parse(view, context.clone(), parser);

        view.skipWhitespaceAndComments(context.tokens);
        if (!result.success || lambdaToken.can_parse(view) || colonToken.can_parse(view))
        {
            return false;
        }

        this.addToCache(source.source, source.offset, context.currentMode, { loc: { start: source.getPosition(), end: view.getPosition() }, node: result });

        return true;
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser)
    {
        // const start = source.getPosition();
        const match = this.getMatches(source.source, source.offset, context.currentMode);
        if (match)
        {
            source.offset = match.loc.end.offset;
            augmentResults(context, match.node);
            return context.pass(match.node.output!);
        }
        console.warn('Not going through type cache ???');
        // debugger;
        return super.parse(source, context, parser);
    }
}
