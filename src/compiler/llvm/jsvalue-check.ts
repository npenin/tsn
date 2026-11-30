/**
 * Where a JSValue and an address of bytes (`ptr`) meet without a conversion. Both are `i8*` in the IR, so LLVM accepts
 * it: this is the only thing that can tell. It reports and rejects nothing (DYNAMIC_CALL_PLAN.md).
 */
import { isBytePointer, type LLVMIRModule, type LLVMIRType, type LLVMIRValue } from '../../llvm-adapter/llvm-ir-ast.js';

export interface JSValueMix
{
    /** the function where it happens */
    in: string;
    what: 'store' | 'load' | 'argument' | 'result' | 'return' | 'select' | 'phi';
    /** the callee, for an argument or a result */
    of?: string;
    /** the type the place has */
    expected: 'JSValue' | 'ptr';
}

const bare = (name: string): string => name.replace(/^[@%]/, '');

/** one side is a JSValue and the other an address, at the same depth (a value, or a pointer to values) */
function mixed(a: LLVMIRType | undefined, b: LLVMIRType | undefined): boolean
{
    if (!a || !b)
        return false;
    if (isBytePointer(a) && isBytePointer(b))
        return (a.kind === 'jsvalue') !== (b.kind === 'jsvalue');
    return a.kind === 'ptr' && b.kind === 'ptr' && mixed(a.to, b.to);
}

export function findJSValueMixes(module: LLVMIRModule): JSValueMix[]
{
    const mixes: JSValueMix[] = [];
    const declarations = new Map(module.functions.map(func => [bare(func.name), func]));
    for (const func of module.functions)
    {
        const check = (what: JSValueMix['what'], place: LLVMIRType | undefined, value: LLVMIRValue | LLVMIRType | undefined, of?: string): void =>
        {
            // a constant (`null`) is both
            if (value && String(value.kind).startsWith('const-'))
                return;
            const type = value && 'type' in value ? value.type as LLVMIRType : value as LLVMIRType | undefined;
            if (mixed(place, type))
                mixes.push({ in: func.name, what, ...(of ? { of } : {}), expected: mentionsValue(place!) ? 'JSValue' : 'ptr' });
        };
        for (const block of func.blocks)
            for (const instruction of block.instructions)
                switch (instruction.kind)
                {
                    case 'store':
                        if (instruction.ptr.type.kind === 'ptr')
                            check('store', instruction.ptr.type.to, instruction.value);
                        break;
                    case 'load':
                        if (instruction.ptr.type.kind === 'ptr')
                            check('load', instruction.ptr.type.to, instruction.type);
                        break;
                    case 'ret':
                        if (instruction.value)
                            check('return', func.returnType, instruction.value);
                        break;
                    case 'select':
                        check('select', instruction.type, instruction.trueValue);
                        check('select', instruction.type, instruction.falseValue);
                        break;
                    case 'phi':
                        for (const incoming of instruction.incomings)
                            check('phi', instruction.type, incoming.value);
                        break;
                    case 'call':
                    {
                        if (instruction.func.kind !== 'var')
                            break;
                        const name = bare(instruction.func.name);
                        const callee = declarations.get(name);
                        if (!callee)
                            break;
                        instruction.args.forEach((arg, index) => check('argument', callee.parameters[index]?.type, arg, name));
                        if (instruction.result !== undefined)
                            check('result', callee.returnType, instruction.type, name);
                        break;
                    }
                }
    }
    return mixes;
}

const mentionsValue = (type: LLVMIRType): boolean => type.kind === 'jsvalue' || type.kind === 'ptr' && mentionsValue(type.to);
