import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class InsertElementRenderPlugin extends BaseInstructionRenderPlugin<'insertelement'>
{
    constructor() { super('insertelement'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'insertelement'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`%${node.result} = insertelement ${walker.renderType(node.type)} ${walker.renderValue(node.vector)}, ${walker.renderType({ kind: 'i32' })} ${walker.renderValue(node.element)}, ${walker.renderValue(node.index)}`);
    }
}
