import type { PipelineRunResult } from '../../index.js';
import type { LLVMIRModule } from '../llvm-ir-ast.js';
import { LLVMRenderPlugin, type LLVMAstNode } from './types.js';


export class ModuleRenderPlugin extends LLVMRenderPlugin<LLVMIRModule>
{
    constructor()
    {
        super((input: LLVMAstNode): input is LLVMIRModule =>
        {
            return input.kind === 'module';
        },

            (node, context, walker): PipelineRunResult<string> =>
            {
                let result = '';
                for (const global of node.globals ?? [])
                {
                    const inst = walker['llvm-serialize'](global, context, walker);
                    if (!inst.success)
                        return inst;
                    result += `${inst.output}\n`;
                }
                for (const func of node.functions ?? [])
                {
                    const inst = walker['llvm-serialize'](func, context, walker);
                    if (!inst.success)
                        return inst;
                    result += inst.output;
                }
                return context.pass(result);
            });
    }
}
