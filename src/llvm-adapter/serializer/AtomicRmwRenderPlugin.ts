import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class AtomicRmwRenderPlugin extends BaseInstructionRenderPlugin<'atomicrmw'>
{
    constructor() { super('atomicrmw'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'atomicrmw'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        const ptrType = node.ptr.type || { kind: 'ptr', to: { kind: 'i32' } };
        return context.pass(`atomicrmw ${node.op} ${walker.renderType(ptrType)} ${walker.renderValue(node.ptr)}, ${walker.renderValue(node.value)} ${node.ordering}`);
    }
}
