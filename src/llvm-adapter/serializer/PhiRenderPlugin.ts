import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class PhiRenderPlugin extends BaseInstructionRenderPlugin<'phi'>
{
    constructor() { super('phi'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'phi'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        const incomings = node.incomings.map(inc => `[ ${walker.renderValue(inc.value)}, %${inc.label} ]`).join(', ');
        return context.pass(`%${node.result} = phi ${walker.renderType(node.type)} ${incomings}`);
    }
}
