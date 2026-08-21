import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class ShuffleVectorRenderPlugin extends BaseInstructionRenderPlugin<'shufflevector'>
{
    constructor() { super('shufflevector'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'shufflevector'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`%${node.result} = shufflevector ${walker.renderType(node.type)} ${walker.renderValue(node.vector1)}, ${walker.renderType(node.type)} ${walker.renderValue(node.vector2)}, ${walker.renderType(node.type)} ${walker.renderValue(node.mask)}`);
    }
}
