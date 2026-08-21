import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class CallRenderPlugin extends BaseInstructionRenderPlugin<'call'>
{
    constructor() { super('call'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'call'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        const args = node.args.map(arg => `${walker.renderType(arg.type)} ${walker.renderValue(arg)}`).join(', ');
        const result = `${walker.renderValue(node.func)}(${args})`;
        if (node.result)
            return context.pass(`%${node.result} = call ${walker.renderType(node.type)} ${result}`);

        else
            return context.pass(`call ${walker.renderType(node.type)} ${result}`);
    }
}
