import type { LLVMIRBasicBlock } from '../llvm-ir-ast.js';
import { LLVMRenderPlugin, type LLVMAstNode } from './types.js';


export class BlockRenderPlugin extends LLVMRenderPlugin<LLVMIRBasicBlock>
{
    constructor()
    {
        super((input: LLVMAstNode) => input.kind === 'block',
            (node: LLVMIRBasicBlock, context, walker) =>
            {
                let result = `${node.label}:\n`;
                for (const instruction of node.instructions)
                {
                    const inst = walker['llvm-serialize'](instruction, context, walker);
                    if (!inst.success)
                        return inst;
                    result += `  ${inst.output}\n`;
                }
                return context.pass(result);
            });
    }
}
