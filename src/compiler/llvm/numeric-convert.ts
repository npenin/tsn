import type { LLVMIRType, LLVMIRValue } from '../../llvm-adapter/llvm-ir-ast.js';
import type { LLVMCodeGenContext } from './codeGenContext.js';
import { emitECMAScriptStringToCString } from './plugins/operators/ecmascript-string-cstring.js';
import { irKind, isPointer } from '../../llvm-adapter/llvm-ir-ast.js';

// (plain: no `any` boxing, see numeric-coerce.ts) Implicit int<->int, int<->float and float<->float conversion shared by binary ops and calls.
export function coercePlain(value: LLVMIRValue, targetType: LLVMIRType, context: LLVMCodeGenContext): LLVMIRValue | undefined
{
    if (irKind(value.type) === irKind(targetType))
        return value;
    if (value.type.kind === 'opaque' || targetType.kind === 'opaque')
        return undefined;

    // pointer targets: `undefined` / `0` literals are the null pointer; other pointers are bitcast
    if (isPointer(targetType) || targetType.kind === 'cstring')
    {
        if (value.kind === 'const-null')
            return { ...value, type: targetType };
        if (value.kind === 'const-int' && (value.value === 0 || value.value === -1))
            return { kind: 'const-null', type: targetType };
        // a string is an object, not the bytes `cstring` points at: its text is copied out (NUL-terminated)
        if (targetType.kind === 'cstring' && value.kind === 'ssa' && value.type.kind === 'ptr' && value.type.to.kind === 'struct' && /(^|\.)ECMAScriptString$/.test(value.type.to.name))
        {
            const converted = emitECMAScriptStringToCString(value, context, false);
            return 'error' in converted ? undefined : converted;
        }
        if (isPointer(value.type) || value.type.kind === 'cstring')
        {
            const result = context.nextSSA();
            context.currentBlock!.instructions.push({ kind: 'cast', op: 'bitcast', result, value, toType: targetType });
            return { kind: 'ssa', name: result, type: targetType };
        }
        return undefined;
    }

    const integerWidth = (type: LLVMIRType): number | undefined =>
    {
        switch (type.kind)
        {
            case 'i1': return 1;
            case 'i8':
            case 'u8': return 8;
            case 'i16':
            case 'u16': return 16;
            case 'i32':
            case 'u32': return 32;
            case 'i64':
            case 'u64': return 64;
            case 'i128':
            case 'u128': return 128;
            default: return undefined;
        }
    };
    const isFloat = (type: LLVMIRType): boolean => type.kind === 'float' || type.kind === 'double';
    const unsignedInt = (type: LLVMIRType): boolean => type.kind.startsWith('u') || type.kind === 'i1';
    if (isFloat(targetType) && integerWidth(value.type) !== undefined)
    {
        if (value.kind === 'const-int')
            return { kind: 'const-float', value: Number(value.value), type: targetType };
        const result = context.nextSSA();
        context.currentBlock!.instructions.push({ kind: 'cast', op: unsignedInt(value.type) ? 'uitofp' : 'sitofp', result, value, toType: targetType });
        return { kind: 'ssa', name: result, type: targetType };
    }
    // a number used as a boolean is truthy when it is neither zero nor NaN (a cast would read `4` as `false`)
    if (targetType.kind === 'i1' && isFloat(value.type))
    {
        const result = context.nextSSA();
        context.currentBlock!.instructions.push({ kind: 'fcmp', result, type: value.type, cond: 'one', left: value, right: { kind: 'const-float', value: 0, type: value.type } });
        return { kind: 'ssa', name: result, type: targetType };
    }
    if (targetType.kind === 'i1' && integerWidth(value.type) !== undefined && integerWidth(value.type)! > 1)
    {
        const result = context.nextSSA();
        context.currentBlock!.instructions.push({ kind: 'icmp', result, type: value.type, cond: 'ne', left: value, right: { kind: 'const-int', value: 0, type: value.type } });
        return { kind: 'ssa', name: result, type: targetType };
    }
    if (isFloat(value.type) && integerWidth(targetType) !== undefined)
    {
        const result = context.nextSSA();
        context.currentBlock!.instructions.push({ kind: 'cast', op: unsignedInt(targetType) ? 'fptoui' : 'fptosi', result, value, toType: targetType });
        return { kind: 'ssa', name: result, type: targetType };
    }
    if (isFloat(value.type) && isFloat(targetType))
    {
        const result = context.nextSSA();
        context.currentBlock!.instructions.push({ kind: 'cast', op: value.type.kind === 'float' ? 'fpext' : 'fptrunc', result, value, toType: targetType });
        return { kind: 'ssa', name: result, type: targetType };
    }
    const sourceWidth = integerWidth(value.type);
    const targetWidth = integerWidth(targetType);
    if (sourceWidth === undefined || targetWidth === undefined)
        return undefined;
    if (sourceWidth === targetWidth)
        return { ...value, type: targetType };

    const result = context.nextSSA();
    const op = sourceWidth > targetWidth
        ? 'trunc'
        : value.type.kind.startsWith('u') || value.type.kind === 'i1' ? 'zext' : 'sext';
    context.currentBlock!.instructions.push({ kind: 'cast', op, result, value, toType: targetType });
    return { kind: 'ssa', name: result, type: targetType };
}

