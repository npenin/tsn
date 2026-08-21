import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class FenceRenderPlugin extends BaseInstructionRenderPlugin<'fence'>
{
    constructor() { super('fence'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'fence'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`fence ${node.ordering}`);
    }
}
