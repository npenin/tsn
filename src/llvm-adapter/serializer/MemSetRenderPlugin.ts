import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class MemSetRenderPlugin extends BaseInstructionRenderPlugin<'memset'>
{
    constructor() { super('memset'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'memset'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`call void @llvm.memset.p0.i64(${walker.renderValue(node.dest)}, ${walker.renderValue(node.val)}, ${walker.renderValue(node.len)}, i1 false)`);
    }
}
