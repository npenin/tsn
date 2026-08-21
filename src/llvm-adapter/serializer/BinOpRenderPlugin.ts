import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class BinOpRenderPlugin extends BaseInstructionRenderPlugin<'binop'>
{
    constructor() { super('binop'); }

    handle(node: Extract<LLVMIRInstruction, { kind: 'binop'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        let flags = '';
        if (node.nsw)
            flags += ' nsw';
        if (node.nuw)
            flags += ' nuw';
        return context.pass(`%${node.result} = ${node.op} ${walker.renderType(node.type)} ${walker.renderValue(node.left)}, ${walker.renderValue(node.right)}${flags}`);
    }
}
