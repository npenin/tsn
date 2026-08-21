import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class ResumeRenderPlugin extends BaseInstructionRenderPlugin<'resume'>
{
    constructor() { super('resume'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'resume'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`resume ${walker.renderType(node.value.type || { kind: 'i32' })} ${walker.renderValue(node.value)}`);
    }
}
