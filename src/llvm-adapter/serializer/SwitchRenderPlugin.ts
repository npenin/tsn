import type { PipelineContext, PipelineRunResult } from '../../index.js';
import type { LLVMIRInstruction } from '../llvm-ir-ast.js';
import { BaseInstructionRenderPlugin } from './instruction-plugins.js';
import type { LLVMNodeRenderer } from './types.js';


export class SwitchRenderPlugin extends BaseInstructionRenderPlugin<'switch'>
{
    constructor() { super('switch'); }
    handle(node: Extract<LLVMIRInstruction, { kind: 'switch'; }>, context: PipelineContext<'llvm-serialize'>, walker: LLVMNodeRenderer): PipelineRunResult<string>
    {
        let result = `switch ${walker.renderType(node.type)} ${walker.renderValue(node.value)}, label %${node.defaultLabel} [\n`;
        for (const caseItem of node.cases)
        {
            result += `    ${walker.renderType(node.type)} ${walker.renderValue(caseItem.value)}, label %${caseItem.label}\n`;
        }
        result += '  ]';
        return context.pass(result);
    }
}
