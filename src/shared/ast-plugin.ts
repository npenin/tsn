import type { ExpressionLite } from "../parser/expressions/expression.js";
import type { Statement } from "../parser/statements/index.js";
import type { Plugin } from "./plugin.js";

/**
 * Core concept 1: TransformPlugin
 *
 * The fundamental transformation abstraction. Takes an input and produces an output
 * within a given context. The composer enables recursive delegation to a parent walker.
 *
 * All phase-specific plugins derive from this:
 * - Parser phase:   TransformPlugin<StringCursor, ASTNode, Parser>
 * - Emit phase:     TransformPlugin<ASTNode, CompilerResult<TOutput>, TContext>
 * - Semantic phase:  TransformPlugin<ASTNode, AnalysisResult, ISemanticContext>
 */
export interface TransformPlugin<
    TInput,
    TOutput,
    TContext = void,
    TComposer = unknown
>
    extends Plugin
{
    /**
     * Determine if this plugin can handle the given input.
     */
    canHandle(input: TInput, context: TContext, composer: TComposer): boolean;

    /**
     * Transform the input to the output.
     */
    handle(input: TInput, context: TContext, composer: TComposer): TOutput;
}

/**
 * An AstPlugin is a TransformPlugin specialized for AST nodes.
 * Input for canHandle uses the broad ExpressionLite | Statement union,
 * while handle operates on the narrowed TAstNode type.
 */
export interface AstPlugin<
    TAstNode = ExpressionLite | Statement,
    TContext = void,
    TOutput = string | undefined | void,
    TComposer = unknown
>
    extends Plugin
{
    canHandle(expression: ExpressionLite | Statement, context: TContext, composer: TComposer): boolean;
    handle(expression: TAstNode, context: TContext, composer: TComposer): TOutput;
}