import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { i1Type, i32Type, i64Type, i8Type, f64Type, isValue, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { CallExpression } from '../../../../parser/expressions/call-expression.js';
import { coerceNumeric } from '../../numeric-coerce.js';
import { getSemanticType, lowerSemanticType } from '../type-inference/inferred-type.js';
import type { CompilerResult, ILLVMEmitPlugin, LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

import { cast, fromSlot, slotType, toSlot } from '../slots.js';
export { fromSlot, toSlot };

/**
 * `Map` and `Set` are backed by a type-erased runtime (collections.tsn) whose keys and values are
 * pointer-sized slots. These helpers convert a typed value to a slot and back.
 */
const publicMethods = new Set(['get', 'set', 'has', 'delete', 'clear', 'keys', 'values', 'entries', 'add']);

/** Is `type` a Map / Set pointer, and `methodName` one of its public (slot-converting) methods? */
export function isCollectionCall(type: LLVMIRType | undefined, methodName: string): boolean
{
    return type?.kind === 'ptr' && type.to.kind === 'struct' && (type.to.name === 'class.Map' || type.to.name === 'class.Set')
        && publicMethods.has(methodName);
}

/** Runtime return type per method (everything else is a slot). */
function runtimeReturnType(receiver: LLVMIRType, methodName: string, expected: LLVMIRType | undefined): LLVMIRType
{
    switch (methodName)
    {
        case 'has': case 'delete': return i1Type;
        case 'clear': return { kind: 'void' };
        case 'set': case 'add': return receiver;
        case 'keys': case 'values': case 'entries': return expected ?? slotType;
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
