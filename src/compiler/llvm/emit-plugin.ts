import type { CodeGenContext } from '../../shared/CodeGenContext.js';
import type { ExpressionLite } from '../../parser/expressions/expression.js';
import type { LLVMCodeGenContext } from './codeGenContext.js';
import type { LLVMIRBasicBlock, LLVMIRInstruction, LLVMIRModule, LLVMIRType, LLVMIRValue } from '../../llvm-adapter/llvm-ir-ast.js';
import { type ASTNoPhaseSupport, type PhasePlugin, type PhaseSupport, type PipelineContext, type PipelineRunResult } from '../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../shared/extensions.js';
import type { TypeInference, TypeInferenceContext } from '../semantic/plugins/type-inference.js';

export type LLVMOutput = LLVMIRInstruction | LLVMIRValue | LLVMIRModule | LLVMIRBasicBlock;

export type CompilerResult<TOutput = LLVMOutput> = PipelineRunResult<TOutput>;

/**
 * Emit phase plugin: TransformPlugin<ASTNode, CompilerResult<TOutput>, TContext>
 *
 * Transforms AST nodes to output in a given code generation context.
 * For LLVM target, the emit phase is split into 2 passes:
 *   Pass 1 (emit): AST → CompilerResult<LLVMOutput>
 *   Pass 2 (llvm): LLVMOutput → CompilerResult<string>
 */
export type IEmitPlugin<TOutput, TInput extends LocatedASTNode, TContext extends CodeGenContext<any, any>, TRoot extends IEmitPlugin<TOutput, LocatedASTNode, TContext, any> = IEmitPlugin<TOutput, LocatedASTNode, TContext, any>> =
    PhaseSupport<
        'emit',
        TContext,
        LocatedASTNode,
        TInput,
        TOutput,
        TOutput,
        Located & (ExpressionLite),
        TRoot>;


export abstract class EmitPlugin<
    TOutput,
    TInput extends LocatedASTNode = LocatedASTNode,
    TContext extends CodeGenContext<any, any> = CodeGenContext<any, any>,
    TRoot extends IEmitPlugin<TOutput, LocatedASTNode, TContext, any> = IEmitPlugin<TOutput, LocatedASTNode, TContext, any>
>
    implements IEmitPlugin<TOutput, TInput, TContext, TRoot>
{
    abstract can_emit(node: LocatedASTNode, context: TContext, root: TRoot, previous?: Partial<Located> & ExpressionLite | undefined): boolean;
    abstract emit(node: Partial<Located> & TInput, context: TContext, root: TRoot, previous?: Partial<Located> & ExpressionLite | undefined): PipelineRunResult<TOutput>;
    // can_walk(node: LocatedASTNode, context: PipelineContext<any>, root: ASTNoPhaseSupport, previous?: Located & (ExpressionLite) | undefined): boolean
    // {
    //     if (context.currentPhase === 'emit')
    //         return this.can_emit(node, context as TContext, root as TRoot, previous);
    //     return false;
    // }
    // walk(node: Located & (TInput), context: PipelineContext<any>, root: ASTNoPhaseSupport, previous?: Located & ExpressionLite | undefined): PipelineRunResult<any>
    // {
    //     if (context.currentPhase === 'emit')
    //         return this.emit(node, context as TContext, root as TRoot, previous);
    //     return context.reportRecoverableError(`Plugin ${this.constructor.name} cannot handle nodes in phase ${context.currentPhase}`);
    // }
}

export type ILLVMEmitPlugin<TOutput extends LocatedASTNode = LocatedASTNode>
    = IEmitPlugin<LLVMOutput, TOutput, LLVMCodeGenContext>;

/** LLVM Pass 1: AST → CompilerResult<LLVMOutput> */
export abstract class LLVMEmitPlugin<TOutput extends LocatedASTNode = LocatedASTNode>
    extends EmitPlugin<LLVMOutput, TOutput, LLVMCodeGenContext>
    implements ILLVMEmitPlugin<TOutput>
{
    // can_emit(node: LocatedASTNode, context: LLVMCodeGenContext, root: ILLVMEmitPlugin<LocatedASTNode>, previous?: Located & (ExpressionLite) | undefined): boolean
    // {
    //     return this.can_walk(node, context, root as any, previous);
    // }
}


export type ILLVMTypeInference<TOutput extends LocatedASTNode> = TypeInference<TOutput, LLVMIRType, 'llvmInferType'>;
export type LLVMTypeInferenceContext = TypeInferenceContext<LLVMIRType, 'llvmInferType'>;
// export type LLVMWalkerPlugin = WalkerPlugin<LLVMIRType, LLVMCodeGenContext, ExpressionLite | Statement, CompilerResult>;