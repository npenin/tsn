import type { EmitPlugin, IEmitPlugin } from "../compiler/llvm/emit-plugin.js";
import type { ExpressionLite } from "../parser/expressions/expression.js";
import type { Statement } from "../parser/statements/index.js";
import type { CodeGenContext } from "./CodeGenContext.js";
import type { ASTNode, Located, LocatedASTNode } from "./extensions.js";
import type { ParserPlugin } from "./parser-plugin.js";

/**
 * Plugin for parsing statements (follows the same pattern as ParserPlugin).
 */
export type StatementParserPlugin<T extends Statement = Statement, TType = string> = ParserPlugin<Located & T, TType>;

/**
 * Plugin for emitting statements (TransformPlugin for emit phase).
 */
export type StatementEmitPlugin<T extends Located & Statement = Located & Statement, TOutput = unknown, TContext extends CodeGenContext = CodeGenContext, TRoot extends IEmitPlugin<TOutput, LocatedASTNode, TContext> = IEmitPlugin<TOutput, LocatedASTNode, TContext>>
    = IEmitPlugin<TOutput, T, TContext, TRoot>
/**
 * Unified statement plugin that handles both parsing and emission.
 * 
 * Because parser plugins use (StringCursor, Parser) and emit plugins use (ASTNode, Context),
 * the unified plugin uses any-typed overloads. Phase dispatch happens via context.phase.
 */
export interface StatementPlugin<T extends Located & Statement = Located & Statement, TType = string, TOutput = unknown, TContext extends CodeGenContext<any, any> = CodeGenContext<any, any>, TRoot extends IEmitPlugin<TOutput, LocatedASTNode, TContext> = IEmitPlugin<TOutput, LocatedASTNode, TContext>>
    extends
    StatementParserPlugin<T, TType>,
    StatementEmitPlugin<T, TOutput, TContext, TRoot>
{
    phaseRoot?: undefined;
}