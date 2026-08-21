import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class MemCpyRenderPlugin extends BaseInstructionRenderPlugin<'memcpy'>
{
    constructor() { super('memcpy'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'memcpy'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`call void @llvm.memcpy.p0.p0.i64(${walker.renderValue(node.dest)}, ${walker.renderValue(node.src)}, ${walker.renderValue(node.len)}, i1 false)`);
    }
}
