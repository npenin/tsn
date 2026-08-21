import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class CommentRenderPlugin extends BaseInstructionRenderPlugin<'comment'>
{
    constructor() { super('comment'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'comment'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`; ${node.text}`);
    }
}
