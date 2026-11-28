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
        // a variadic callee has to be called through its whole type, or the extra arguments follow the wrong ABI
        const signature = node.func.type.kind === 'function' && node.func.type.parameters.at(-1)?.type.kind === 'vararg'
            ? ` (${node.func.type.parameters.map(parameter => parameter.type.kind === 'vararg' ? '...' : walker.renderType(parameter.type)).join(', ')})`
            : '';
        const call = `call ${walker.renderType(node.type)}${signature} ${result}`;
        return context.pass(node.result ? `%${node.result} = ${call}` : call);
    }
}
