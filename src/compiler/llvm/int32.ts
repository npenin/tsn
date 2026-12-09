import { i1Type, i32Type, i64Type, f64Type, type LLVMIRBinaryOp, type LLVMIRType, type LLVMIRValue } from '../../llvm-adapter/llvm-ir-ast.js';
import type { LLVMCodeGenContext } from './codeGenContext.js';
import { coerceNumeric } from './numeric-coerce.js';

function binop(context: LLVMCodeGenContext, op: LLVMIRBinaryOp['op'], type: LLVMIRType, left: LLVMIRValue, right: LLVMIRValue): LLVMIRValue
{
    const result = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'binop', op, result, type, left, right });
    return { kind: 'ssa', name: result, type };
}

/** ECMAScript ToInt32 of a number: modulo 2^32, with NaN and the infinities giving 0. */
export function toInt32(value: LLVMIRValue, context: LLVMCodeGenContext): LLVMIRValue | undefined
{
    const double = coerceNumeric(value, f64Type, context);
    if (!double)
        return undefined;
    const remainder = binop(context, 'frem', f64Type, double, { kind: 'const-float', value: 4294967296, type: f64Type });
    const ordered = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'fcmp', result: ordered, type: f64Type, cond: 'ord', left: remainder, right: remainder });
    const finite = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'select', result: finite, condition: { kind: 'ssa', name: ordered, type: i1Type },
        trueValue: remainder, falseValue: { kind: 'const-float', value: 0, type: f64Type }, type: f64Type,
    });
    const wide = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'cast', op: 'fptosi', result: wide, value: { kind: 'ssa', name: finite, type: f64Type }, toType: i64Type });
    const narrow = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'cast', op: 'trunc', result: narrow, value: { kind: 'ssa', name: wide, type: i64Type }, toType: i32Type });
    return { kind: 'ssa', name: narrow, type: i32Type };
}

/** A 32-bit integer back to a number, read as unsigned for `>>>`. */
export function int32ToNumber(value: LLVMIRValue, context: LLVMCodeGenContext, unsigned = false): LLVMIRValue
{
    const result = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'cast', op: unsigned ? 'uitofp' : 'sitofp', result, value, toType: f64Type });
    return { kind: 'ssa', name: result, type: f64Type };
}

const bitOps: Record<string, LLVMIRBinaryOp['op']> = { '&': 'and', '|': 'or', '^': 'xor', '<<': 'shl', '>>': 'ashr', '>>>': 'lshr' };

export function isBitOperator(operator: string): boolean
{
    return operator in bitOps;
}

/** `a & b`, `a << b`, ... on numbers: both sides through ToInt32, the result a number again. */
export function emitNumberBitOp(operator: string, left: LLVMIRValue, right: LLVMIRValue, context: LLVMCodeGenContext): LLVMIRValue | undefined
{
    const a = toInt32(left, context);
    let b = toInt32(right, context);
    if (!a || !b)
        return undefined;
    // only the low five bits of a shift count are used
    if (operator === '<<' || operator === '>>' || operator === '>>>')
        b = binop(context, 'and', i32Type, b, { kind: 'const-int', value: 31, type: i32Type });
    return int32ToNumber(binop(context, bitOps[operator]!, i32Type, a, b), context, operator === '>>>');
}

/** `a ** b` on numbers */
export function emitPower(left: LLVMIRValue, right: LLVMIRValue, context: LLVMCodeGenContext): LLVMIRValue | undefined
{
    const base = coerceNumeric(left, f64Type, context);
    const exponent = coerceNumeric(right, f64Type, context);
    if (!base || !exponent)
        return undefined;
    const name = 'llvm.pow.f64';
    const parameters = [{ name: 'x', type: f64Type }, { name: 'y', type: f64Type }];
    if (!context.module.functions.some(func => func.name === name))
        context.module.functions.push({ kind: 'function', name, returnType: f64Type, parameters, blocks: [], linkage: 'external' });
    const result = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'call', result, func: { kind: 'var', name, type: { kind: 'function', returnType: f64Type, parameters } },
        args: [base, exponent], type: f64Type,
    });
    return { kind: 'ssa', name: result, type: f64Type };
}
