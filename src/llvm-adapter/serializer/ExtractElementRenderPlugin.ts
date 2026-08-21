import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class ExtractElementRenderPlugin extends BaseInstructionRenderPlugin<'extractelement'>
{
    constructor() { super('extractelement'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'extractelement'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`%${node.result} = extractelement ${walker.renderType(node.type)} ${walker.renderValue(node.vector)}, ${walker.renderValue(node.index)}`);
    }
}
