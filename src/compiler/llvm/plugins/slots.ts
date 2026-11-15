import type { LLVMCodeGenContext } from '../codeGenContext.js';
import { f64Type, i64Type, i8Type, type LLVMIRType, type LLVMIRValue } from '../../../llvm-adapter/llvm-ir-ast.js';

/** Pointer-sized slots: how values of unknown static type (collections, generics, object properties) are stored. */
export const slotType: LLVMIRType = { kind: 'ptr', to: i8Type };

/** Byte size of one slot: the larger of a pointer and a double, 8 on every supported target. */
export const slotSize = 8;

export function cast(context: LLVMCodeGenContext, op: 'bitcast' | 'inttoptr' | 'ptrtoint' | 'zext' | 'sext' | 'trunc' | 'fpext' | 'fptrunc', value: LLVMIRValue, toType: LLVMIRType): LLVMIRValue
{
    const result = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'cast', op, result, value, toType });
    return { kind: 'ssa', name: result, type: toType };
}

const integerBits = (type: LLVMIRType): number | undefined =>
{
    switch (type.kind)
    {
        case 'i1': return 1;
        case 'i8': case 'u8': return 8;
        case 'i16': case 'u16': return 16;
        case 'i32': case 'u32': return 32;
        case 'i64': case 'u64': return 64;
        default: return undefined;
    }
};

export function toSlot(context: LLVMCodeGenContext, value: LLVMIRValue): LLVMIRValue | undefined
{
    const type = value.type;
    if (type.kind === 'ptr' || type.kind === 'cstring')
        return type.kind === 'ptr' && type.to.kind === 'i8' ? value : cast(context, 'bitcast', value, slotType);
    if (type.kind === 'float')
        return toSlot(context, cast(context, 'fpext', value, f64Type));
    if (type.kind === 'double')
        return cast(context, 'inttoptr', cast(context, 'bitcast', value, i64Type), slotType);
    const bits = integerBits(type);
    if (bits === undefined)
        return undefined;
    const wide = bits === 64 ? value : cast(context, bits === 1 || type.kind.startsWith('u') ? 'zext' : 'sext', value, i64Type);
    return cast(context, 'inttoptr', wide, slotType);
}

export function fromSlot(context: LLVMCodeGenContext, slot: LLVMIRValue, target: LLVMIRType): LLVMIRValue | undefined
{
    if (target.kind === 'ptr' || target.kind === 'cstring')
        return target.kind === 'ptr' && target.to.kind === 'i8' ? slot : cast(context, 'bitcast', slot, target);
    const bits = cast(context, 'ptrtoint', slot, i64Type);
    if (target.kind === 'double')
        return cast(context, 'bitcast', bits, f64Type);
    if (target.kind === 'float')
        return cast(context, 'fptrunc', cast(context, 'bitcast', bits, f64Type), target);
    const width = integerBits(target);
    if (width === undefined)
        return undefined;
    return width === 64 ? bits : cast(context, 'trunc', bits, target);
}

