import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class CatchRenderPlugin extends BaseInstructionRenderPlugin<'catch'>
{
    constructor() { super('catch'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'catch'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        return context.pass(`%${node.result} = extractvalue { ${walker.renderType(node.type)}, i32 } ${walker.renderValue(node.exception)}, 0`);
    }
}
