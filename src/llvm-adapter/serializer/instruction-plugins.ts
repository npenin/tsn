import type { PipelineContext, PipelineRunResult } from '../../pipeline/types.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';

import { LLVMRenderPlugin, type LLVMAstNode, type LLVMNodeRenderer } from './types.js';

export abstract class BaseInstructionRenderPlugin<TKind extends LLVMIRInstruction['kind']>
    extends LLVMRenderPlugin<Extract<LLVMIRInstruction, { kind: TKind }>>
{
    constructor(private readonly kind: TKind)
    {
        super((input) => this.canHandle(input), (node, context, walker) => this.handle(node, context, walker));
    }

    canHandle(input: LLVMAstNode): input is Extract<LLVMIRInstruction, { kind: TKind }>
    {
        return input.kind === this.kind;
    }

    abstract handle(
        instruction: Extract<LLVMIRInstruction, { kind: TKind }>,
        context: PipelineContext<'llvm-serialize'>,
        walker: LLVMNodeRenderer
    ): PipelineRunResult<string>;
}
