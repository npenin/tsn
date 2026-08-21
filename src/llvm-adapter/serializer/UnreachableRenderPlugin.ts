import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class UnreachableRenderPlugin extends BaseInstructionRenderPlugin<'unreachable'>
{
    constructor() { super('unreachable'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'unreachable'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass('unreachable');
    }
}
