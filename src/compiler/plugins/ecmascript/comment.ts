import { CommentExpression } from "../../../parser/expressions/comment-expression.js";
import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import { BlockExpressionPlugin } from "../../../parser/helpers/block-plugin.js";
import { Token } from "../../../parser/helpers/token.js";
import type { StringCursor, Parser } from "../../../parser/parser.js";
import type { ParseContext } from "../../../pipeline/types.js";
import type { Located } from "../../../shared/extensions.js";
import type { ParserPlugin } from "../../../shared/parser-plugin.js";

const singleLineComment = new Token('//');
const multiLineCommentStart = new Token('/*');
const multiLineCommentEnd = new Token('*/');

export class SingleLineComment implements ParserPlugin<Located & CommentExpression>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<any>): void
    {
        singleLineComment.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<any>, previous?: ExpressionLite | undefined): boolean
    {
        return context.currentMode !== 'statements' && !previous && singleLineComment.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, root: Parser<any>, previous?: ExpressionLite | undefined)
    {
        const start = source.getPosition();
        singleLineComment.parse(source);

        const commentText = source.exec(/[^\n]+/g)!;
        return context.pass(Object.assign(new CommentExpression(commentText[0], false), { loc: { start, end: source.getPosition() } }));
    }
}

export class MultiLineComment extends BlockExpressionPlugin<Located & CommentExpression>
{
    constructor()
    {
        super(multiLineCommentStart, multiLineCommentEnd, { readMode: 'string', contextMode: 'expressions' });
    }

    readonly pluginTypes = ['parser'] as const;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<any>, previous?: ExpressionLite | undefined): boolean
    {
        return !previous && (context.currentMode !== 'statements') && multiLineCommentStart.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<any>, previous?: ExpressionLite | undefined)
    {
        const start = source.getPosition();
        multiLineCommentStart.parse(source);

        const commentText = multiLineCommentEnd.parseUntil(source).trim();
        return context.pass(Object.assign(new CommentExpression(commentText, false), { loc: { start, end: source.getPosition() } }));
    }
}