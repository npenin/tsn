import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class CondBranchRenderPlugin extends BaseInstructionRenderPlugin<'condbr'>
{
    constructor() { super('condbr'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'condbr'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`br i1 ${walker.renderValue(node.condition)}, label %${node.thenLabel}, label %${node.elseLabel}`);
    }
}
