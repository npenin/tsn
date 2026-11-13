import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { i1Type, i32Type, i64Type, i8Type, f64Type, isValue, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { CallExpression } from '../../../../parser/expressions/call-expression.js';
import { coerceNumeric } from '../../numeric-coerce.js';
import { getSemanticType, lowerSemanticType } from '../type-inference/inferred-type.js';
import type { CompilerResult, ILLVMEmitPlugin, LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

const slotType: LLVMIRType = { kind: 'ptr', to: i8Type };

/**
 * `Map` and `Set` are backed by a type-erased runtime (collections.tsn) whose keys and values are
 * pointer-sized slots. These helpers convert a typed value to a slot and back.
 */
const publicMethods = new Set(['get', 'set', 'has', 'delete', 'clear', 'keys', 'values', 'add']);

/** Is `type` a Map / Set pointer, and `methodName` one of its public (slot-converting) methods? */
export function isCollectionCall(type: LLVMIRType | undefined, methodName: string): boolean
{
    return type?.kind === 'ptr' && type.to.kind === 'struct' && (type.to.name === 'class.Map' || type.to.name === 'class.Set')
        && publicMethods.has(methodName);
}

function cast(context: LLVMCodeGenContext, op: 'bitcast' | 'inttoptr' | 'ptrtoint' | 'zext' | 'sext' | 'trunc' | 'fpext' | 'fptrunc', value: LLVMIRValue, toType: LLVMIRType): LLVMIRValue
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

/** Runtime return type per method (everything else is a slot). */
function runtimeReturnType(receiver: LLVMIRType, methodName: string, expected: LLVMIRType | undefined): LLVMIRType
{
    switch (methodName)
    {
        case 'has': case 'delete': return i1Type;
        case 'clear': return { kind: 'void' };
        case 'set': case 'add': return receiver;
        case 'keys': case 'values': return expected ?? slotType;
        default: return slotType; // get
    }
}

export function emitCollectionCall(
    expression: Located & CallExpression<any, any>,
    methodName: string,
    receiver: LLVMIRValue,
    context: LLVMCodeGenContext,
    walker: ILLVMEmitPlugin,
): CompilerResult
{
    const receiverType = receiver.type as Extract<LLVMIRType, { kind: 'ptr' }>;
    const className = (receiverType.to as { name: string }).name.replace(/^class\./, '');
    const functionName = `${className}.${methodName}`;

    // the method's declared parameter types (K / V already bound): a literal `7` must be stored as a `number`
    const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
    const methodType = typeContext ? getSemanticType(typeContext, expression.method as unknown as LocatedASTNode) : undefined;
    const declaredParameters = methodType?.kind === 'function' ? methodType.parameters : [];

    const args: LLVMIRValue[] = [receiver];
    for (const [index, argument] of expression.arguments.entries())
    {
        const result = walker.emit(argument as ASTNode as LocatedASTNode, context, walker);
        if (!result?.success || !result.output || !isValue(result.output))
            return result ?? context.reportRecoverableError(`${functionName} argument did not produce a value`, expression.loc);
        const declared = declaredParameters[index] ? lowerSemanticType(declaredParameters[index]!.type, typeContext) : undefined;
        const typedValue = declared?.kind === 'native' && declared.native.kind !== result.output.type.kind
            ? coerceNumeric(result.output, declared.native, context) ?? result.output
            : result.output;
        const slot = toSlot(context, typedValue);
        if (!slot)
            return context.reportRecoverableError(`Cannot store a ${result.output.type.kind} in a ${className}`, expression.loc);
        args.push(slot);
    }

    const expected = context.getType(expression) as LLVMIRType | undefined;
    const returnType = runtimeReturnType(receiver.type, methodName, expected);
    const parameters = args.map((arg, index) => ({ name: index === 0 ? 'this' : `arg${index}`, type: arg.type }));

    if (!context.module.functions.some(func => func.name === functionName))
        context.module.functions.unshift({ kind: 'function', name: functionName, returnType, parameters, blocks: [], linkage: 'external' });

    const result = returnType.kind === 'void' ? undefined : context.nextSSA();
    const call = {
        kind: 'call',
        ...(result ? { result } : {}),
        func: { kind: 'var', name: functionName, type: { kind: 'function', returnType, parameters } },
        args,
        type: returnType,
    } as const;
    context.currentBlock!.instructions.push(call);
    if (!result)
        return context.pass(call);

    const value: LLVMIRValue = { kind: 'ssa', name: result, type: returnType };
    if (methodName === 'get' && expected && expected.kind !== 'void')
    {
        const typed = fromSlot(context, value, expected);
        if (!typed)
            return context.reportRecoverableError(`Cannot read a ${expected.kind} out of a ${className}`, expression.loc);
        return context.pass(typed);
    }
    return context.pass(value);
}
