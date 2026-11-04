import type { LLVMIRGlobal } from '../llvm-ir-ast.js';
import { LLVMRenderPlugin } from './types.js';


export class GlobalRenderPlugin extends LLVMRenderPlugin<LLVMIRGlobal>
{
    constructor()
    {
        super((input) =>
        {
            return input.kind === 'global';
        }, (node, context, walker) =>
        {
            if (node.name.startsWith('%') && node.type.kind === 'struct')
            {
                return context.pass(`${node.name} = type ${walker.renderType({ kind: 'type', fields: [...node.type.fields.values()] })}`);
            }

            return context.pass(`@${node.name} = ${node.isConst ? 'constant' : 'global'} ${walker.renderType(node.type)} ${node.value ? walker.renderValue(node.value) : '0'}`);
        });
    }
}
