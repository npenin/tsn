import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class SelectRenderPlugin extends BaseInstructionRenderPlugin<'select'>
{
    constructor() { super('select'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'select'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`%${node.result} = select i1 ${walker.renderValue(node.condition)}, ${walker.renderType(node.type)} ${walker.renderValue(node.trueValue)}, ${walker.renderType(node.type)} ${walker.renderValue(node.falseValue)}`);
    }
}
