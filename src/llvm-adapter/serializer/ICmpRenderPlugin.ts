import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class ICmpRenderPlugin extends BaseInstructionRenderPlugin<'icmp'>
{
    constructor() { super('icmp'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'icmp'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`%${node.result} = icmp ${node.cond} ${walker.renderType(node.type)} ${walker.renderValue(node.left)}, ${walker.renderValue(node.right)}`);
    }
}
