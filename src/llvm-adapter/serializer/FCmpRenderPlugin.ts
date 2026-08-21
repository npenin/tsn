import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class FCmpRenderPlugin extends BaseInstructionRenderPlugin<'fcmp'>
{
    constructor() { super('fcmp'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'fcmp'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`%${node.result} = fcmp ${node.cond} ${walker.renderType(node.type)} ${walker.renderValue(node.left)}, ${walker.renderValue(node.right)}`);
    }
}
