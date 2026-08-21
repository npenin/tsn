import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class CmpXchgRenderPlugin extends BaseInstructionRenderPlugin<'cmpxchg'>
{
    constructor() { super('cmpxchg'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'cmpxchg'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        const weak = node.isWeak ? ' weak' : '';
        const ptrType = node.ptr.type || { kind: 'ptr', to: { kind: 'i32' } };
        return context.pass(`cmpxchg${weak} ${walker.renderType(ptrType)} ${walker.renderValue(node.ptr)}, ${walker.renderValue(node.cmp)}, ${walker.renderValue(node.newVal)} ${node.successOrdering} ${node.failureOrdering}`);
    }
}
