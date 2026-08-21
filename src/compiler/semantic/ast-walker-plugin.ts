/**
 * AST Walker Plugin Interface
 *
 * Core concept: AstWalkerPlugin = TransformPlugin + PhaseWalker
 *
 * Combines the transform capability (canHandle/handle) with phase-specific
 * dispatch (parse/semantic/emit/codegen/llvm handlers).
 */

import type { ExpressionLite } from '../../parser/expressions/expression.js';
import type { Statement } from '../../parser/statements/index.js';
import type { NoPhaseSupport, PipelineContext } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';
import type { ISemanticContext } from '../../shared/ISemanticContext.js';
import type { AnalysisResult } from '../../shared/SemanticAnalyzer.js';

/**
 * All walker phases (parse is handled by parser plugins).
 */
// export type phase = ISemanticContext['phase'];

export type Walker<TAstNode, TContext, TWalker, TOutput> = (expression: TAstNode, context: TContext, composer: TWalker) => TOutput;

/**
 * AstWalkerPlugin = TransformPlugin + PhaseWalker
 *
 * Mixes the transform plugin capability with phase-specific dispatch.
 * This is the main plugin type for walking statements and expressions
 * through different compilation phases.
 */
export type ASTWalkerPlugin<
    TType,
    TContext extends PipelineContext<any> = ISemanticContext<TType>,
    TAstNode extends ExpressionLite | Statement = ExpressionLite | Statement,
    TOutput = AnalysisResult,
    TPrevious extends TAstNode = TAstNode>
    = NoPhaseSupport<Located & TAstNode, TOutput, TContext, Located & TAstNode, Located & TPrevious>
