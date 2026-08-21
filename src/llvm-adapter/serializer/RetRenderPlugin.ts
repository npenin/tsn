import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class RetRenderPlugin extends BaseInstructionRenderPlugin<'ret'>
{
    constructor() { super('ret'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'ret'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        if (node.value)
            return context.pass(`ret ${walker.renderType(node.value.type || { kind: 'i32' })} ${walker.renderValue(node.value)}`);

        else
            return context.pass('${node.kind} void');
    }
}
