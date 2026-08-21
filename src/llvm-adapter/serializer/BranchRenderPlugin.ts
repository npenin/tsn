import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class BranchRenderPlugin extends BaseInstructionRenderPlugin<'br'>
{
    constructor() { super('br'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'br'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`br label %${node.label}`);
    }
}
