/**
 * Moves every `alloca` to the start of its function. One left where its variable is declared allocates again on each
 * turn of a loop, and the stack overflows.
 */
import type { LLVMIRFunction, LLVMIRInstruction, LLVMIRModule } from '../../llvm-adapter/llvm-ir-ast.js';

export function hoistAllocas(module: LLVMIRModule): void
{
    for (const func of module.functions)
        hoist(func);
}

function hoist(func: LLVMIRFunction): void
{
    const entry = func.blocks[0];
    if (!entry)
        return;
    const allocas: LLVMIRInstruction[] = [];
    // numbered values must appear in order, so a moved one gets a name
    const renamed = new Map<string, string>();
    for (const block of func.blocks)
    {
        const kept: LLVMIRInstruction[] = [];
        for (const instruction of block.instructions)
        {
            if (instruction.kind !== 'alloca')
            {
                kept.push(instruction);
                continue;
            }
            if (/^\d+$/.test(instruction.result))
            {
                renamed.set(instruction.result, `local.${instruction.result}`);
                instruction.result = `local.${instruction.result}`;
            }
            allocas.push(instruction);
        }
        block.instructions = kept;
    }
    if (!allocas.length)
        return;

    const seen = new Set<object>();
    const rename = (node: unknown): void =>
    {
        if (!node || typeof node !== 'object' || seen.has(node))
            return;
        seen.add(node);
        const value = node as { kind?: string; name?: string };
        if ((value.kind === 'ssa' || value.kind === 'var') && typeof value.name === 'string')
        {
            const to = renamed.get(String(value.name).replace(/^%/, ''));
            if (to)
                value.name = value.name.startsWith('%') ? `%${to}` : to;
        }
        // (types are shared and hold no value names)
        for (const [key, child] of Object.entries(node))
            if (key !== 'type' && key !== 'toType')
                rename(child);
    };
    for (const block of func.blocks)
        rename(block.instructions);
    entry.instructions.unshift(...allocas);
}
