import type { ExpressionLite } from "../parser/expressions/expression.js";
import type { Parser, StringCursor } from "../parser/parser.js";
import type { Statement } from "../parser/statements/index.js";
import type { ParseContext, PhaseSupport, PipelineRunResult } from "../pipeline/types.js";
import type { ASTNode, Located, LocatedASTNode } from "./extensions.js";

export type WithSpan<T> = T & { span: { line: number, column: number } };

/**
 * Parser phase plugin: TransformPlugin<StringCursor, ASTNode, Parser>
 *
 * Takes a StringCursor as input and outputs an intermediate AST node.
 * The composer parameter carries the previous expression for postfix parsing.
 */
export interface ParserPlugin<
    TOutput extends Partial<Located> = LocatedASTNode,
    TType = string,
>
    extends PhaseSupport<'parse',
        ParseContext,
        StringCursor,
        StringCursor,
        any,
        TOutput,
        any,
        Parser<TType>>
{
    initializeParser?(parser: Parser<TType>): void;

    isPostfix?: boolean;
}

export interface PostfixPlugin<TExpression, TType = string>
    extends ParserPlugin<Located & TExpression, TType>
{
    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & TExpression, minPrecedence?: number): boolean;
    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & TExpression, minPrecedence?: number): PipelineRunResult<Located & TExpression>;
}
