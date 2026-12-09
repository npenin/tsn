/**
 * Extension interfaces for the dynamic compiler.
 * 
 * Defines the plugin interfaces that allow:
 * - Semantic analyzers to run passes over the AST
 * - Code generators to target different backends (LLVM, WebAssembly, X64, etc.)
 * 
 * The compiler core is completely generator-agnostic. Code generation is handled
 * through the CodeGenerator interface, allowing pluggable backends.
 * 
 * See docs/generator-architecture.md for architecture details.
 */

import type { Expression, ExpressionLite } from '../parser/expressions/expression.js';
import type { EmitPlugin } from '../compiler/llvm/emit-plugin.js';
import type { Plugin } from './plugin.js';
import type { Statement } from '../parser/statements/index.js';
import type { ParserPlugin } from './parser-plugin.js';
import type { SemanticAnalyzer } from './SemanticAnalyzer.js';
import type { CodeGenerator } from './CodeGenerator.js';
import type { CodeGenContext } from './CodeGenContext.js';
import type { ASTWalkerPlugin } from '../compiler/semantic/ast-walker-plugin.js';
import type { NoPhaseSupport, PhaseName, PhaseSupport } from '../pipeline/types.js';
import type { SourceSpan } from '../parser/types.js';
import type { ISemanticContext } from './ISemanticContext.js';
import type { LLVMRenderPlugin } from '../llvm-adapter/serializer/types.js';
import type { CompilationOptions } from '../compiler/index.js';
import type { Type } from '../compiler/semantic/plugins/type-inference/_types.js';

// ============================================================================
// Extension Metadata
// ============================================================================

export interface ExtensionMetadata
{
    readonly name: string;
    readonly version: string;
    readonly description?: string;
    readonly author?: string;
    readonly dependencies?: string[];
}

export type Located = { loc: SourceSpan };
export type MaybeLocated = { loc?: SourceSpan | undefined };
export type ASTNode = (ExpressionLite | Statement);
export type LocatedASTNode = MaybeLocated & ASTNode;

export function isLocated(x: unknown): x is Located
{
    return !!x && typeof x == 'object' && 'loc' in x && typeof x.loc == 'object';
}

// ============================================================================
// Operator Registry
// ============================================================================

// ============================================================================
// Extension Types Union
// ============================================================================

type AnyPhaseSupport<TPhase extends PhaseName> =
    TPhase extends PhaseName ? PhaseSupport<TPhase, any, any, any, any, any, any, any> : never;

export type CompilerExtension<TType = string> =
    | ParserPlugin<LocatedASTNode, TType>
    | ParserPlugin<Located & Type<TType>, TType>
    | EmitPlugin<unknown, LocatedASTNode>
    | SemanticAnalyzer<TType, ISemanticContext<TType, PhaseName>>
    | AnyPhaseSupport<PhaseName>
    | NoPhaseSupport<any>
    | CodeGenerator<TType, CodeGenContext<any, any>, any, any>
    | LLVMRenderPlugin
    | OptionPlugin<TType>;

export interface OptionPlugin<TType>
{
    initializeOptions(option: Omit<CompilationOptions<TType>, 'source'>): void;
}