import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class LandingPadRenderPlugin extends BaseInstructionRenderPlugin<'landingpad'>
{
    constructor() { super('landingpad'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'landingpad'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        let result = `%${node.result} = landingpad ${walker.renderType(node.type)}`;
        if (node.cleanup)
            result += ' cleanup';
        for (const clause of node.clauses)
        {
            result += `\n    ${clause.type} ${walker.renderValue(clause.value)}`;
        }
        return context.pass(result);
    }
}
