import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { ILLVMEmitPlugin, CompilerResult, LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { CallExpression } from '../../../../parser/expressions/call-expression.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { f64Type, i1Type, i32Type, isValue, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';
import { coerceNumeric } from '../../numeric-coerce.js';
import { emitTruthiness } from '../../truthiness.js';
import { getSemanticType, lowerSemanticType } from '../type-inference/inferred-type.js';
import { callClosure } from '../statements/closure.js';
import { convertResult, undefinedFor } from '../erasure.js';
import { arrayElementType, castArrayValue, emitArrayFieldPointer, emitArrayPush, emitArrayValues } from './array-emit.js';

/** callback based `Array` methods: compiled to an inline loop calling the closure for each element */
export const arrayCallbackMethods = new Set(['forEach', 'map', 'filter', 'some', 'every', 'findIndex', 'find', 'reduce', 'sort']);

const bytePointer: LLVMIRType = { kind: 'ptr', to: { kind: 'i8' } };

export function emitArrayMethod(
    expression: Located & CallExpression<any, any>,
    methodName: string,
    array: LLVMIRValue,
    context: LLVMCodeGenContext,
    walker: ILLVMEmitPlugin,
): CompilerResult
{
    const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
    const elementType = arrayElementType(context, expression.source);
    const callbackNode = expression.arguments[0] as ASTNode as LocatedASTNode | undefined;
    if (!typeContext || !elementType || !callbackNode)
        return context.reportRecoverableError(`Unable to compile Array.${methodName}`, expression.loc);

    // the callback: a closure plus the signature it was written with
    const callbackSemantic = getSemanticType(typeContext, callbackNode);
    if (callbackSemantic?.kind !== 'function')
        return context.reportRecoverableError(`Array.${methodName} needs a function argument`, expression.loc);
    const lower = (type: Type<any>): LLVMIRType | undefined =>
    {
        const lowered = lowerSemanticType(type, typeContext);
        return lowered?.kind === 'native' ? lowered.native : undefined;
    };
    const callbackReturn = lower(callbackSemantic.returnType);
    const callbackParameters = callbackSemantic.parameters.map(parameter => ({ name: String(parameter.name), type: lower(parameter.type) }));
    if (!callbackReturn || callbackParameters.some(parameter => !parameter.type))
        return context.reportRecoverableError(`Unable to lower the callback of Array.${methodName}`, expression.loc);
    const closureResult = walker.emit(callbackNode, context, walker);
    if (!closureResult.success || !isValue(closureResult.output))
        return closureResult.success ? context.reportRecoverableError('Callback did not produce a value', expression.loc) : closureResult;
    const closure = closureResult.output;

    let initial: LLVMIRValue | undefined;
    if (methodName === 'reduce')
    {
        const initialResult = walker.emit(expression.arguments[1] as ASTNode as LocatedASTNode, context, walker);
        if (!initialResult.success || !isValue(initialResult.output))
            return initialResult.success ? context.reportRecoverableError('reduce needs an initial value', expression.loc) : initialResult;
        initial = initialResult.output;
    }

    const instructions = () => context.currentBlock!.instructions;
    const ssa = (type: LLVMIRType): { name: string; value: LLVMIRValue } => { const name = context.nextSSA(); return { name, value: { kind: 'ssa', name, type } }; };
    const label = (name: string): string => context.nextLabel(name);

    if (methodName === 'sort')
        return emitSort(context, array, closure, elementType, callbackReturn, callbackParameters as { name: string; type: LLVMIRType }[], expression);

    // result holders
    const resultType: LLVMIRType = methodName === 'reduce' ? callbackReturn
        : methodName === 'some' || methodName === 'every' ? i1Type
            : methodName === 'findIndex' ? f64Type : methodName === 'find' ? elementType : i32Type;
    let accumulator: LLVMIRValue | undefined;   // pointer to the slot holding the running result
    let output: LLVMIRValue | undefined;        // `map` / `filter`: the new array
    if (methodName === 'map' || methodName === 'filter')
        output = emitArrayValues(context, [], methodName === 'map' ? callbackReturn : elementType);
    if (methodName === 'reduce' || methodName === 'some' || methodName === 'every' || methodName === 'findIndex' || methodName === 'find')
    {
        const slot = ssa({ kind: 'ptr', to: resultType });
        instructions().push({ kind: 'alloca', result: slot.name, type: resultType });
        const start: LLVMIRValue = methodName === 'reduce'
            ? (coerceNumeric(initial!, resultType, context) ?? initial!)
            : methodName === 'some' ? { kind: 'const-bool', value: false, type: i1Type }
                : methodName === 'every' ? { kind: 'const-bool', value: true, type: i1Type }
                    : methodName === 'find' ? undefinedFor(elementType)
                    : { kind: 'const-float', value: -1, type: f64Type };
        instructions().push({ kind: 'store', value: start, ptr: slot.value });
        accumulator = slot.value;
    }

    // for (let i = 0; i < length; i++)
    const lengthField = emitArrayFieldPointer(context, array, 1, i32Type);
    const length = ssa(i32Type);
    instructions().push({ kind: 'load', result: length.name, type: i32Type, ptr: lengthField });
    const dataField = emitArrayFieldPointer(context, array, 0, bytePointer);
    const dataRaw = ssa(bytePointer);
    instructions().push({ kind: 'load', result: dataRaw.name, type: bytePointer, ptr: dataField });
    const data = castArrayValue(context, dataRaw.value, { kind: 'ptr', to: elementType });
    const indexSlot = ssa({ kind: 'ptr', to: i32Type });
    instructions().push({ kind: 'alloca', result: indexSlot.name, type: i32Type });
    instructions().push({ kind: 'store', value: { kind: 'const-int', value: 0, type: i32Type }, ptr: indexSlot.value });

    const condLabel = label('arr_cond'), bodyLabel = label('arr_body'), endLabel = label('arr_end');
    instructions().push({ kind: 'br', label: condLabel }, { kind: 'label', text: condLabel });
    const index = ssa(i32Type);
    instructions().push({ kind: 'load', result: index.name, type: i32Type, ptr: indexSlot.value });
    const inRange = ssa(i1Type);
    instructions().push({ kind: 'icmp', result: inRange.name, type: i32Type, cond: 'slt', left: index.value, right: length.value });
    instructions().push({ kind: 'condbr', condition: inRange.value, thenLabel: bodyLabel, elseLabel: endLabel }, { kind: 'label', text: bodyLabel });

    const elementPointer = ssa({ kind: 'ptr', to: elementType });
    instructions().push({ kind: 'gep', result: elementPointer.name, type: elementType, ptr: data, indices: [index.value] });
    const element = ssa(elementType);
    instructions().push({ kind: 'load', result: element.name, type: elementType, ptr: elementPointer.value });
    const indexAsNumber = coerceNumeric(index.value, f64Type, context) ?? index.value;

    const callbackArguments = methodName === 'reduce'
        ? (() => { const current = ssa(resultType); instructions().push({ kind: 'load', result: current.name, type: resultType, ptr: accumulator! }); return [current.value, element.value, indexAsNumber]; })()
        : [element.value, indexAsNumber];
    const usedArguments = callbackArguments.slice(0, callbackParameters.length).map((argument, i) =>
    {
        const target = callbackParameters[i]!.type!;
        return argument.type.kind === target.kind ? argument : coerceNumeric(argument, target, context) ?? argument;
    });
    const returned = callClosure(context, closure, callbackReturn, callbackParameters as { name: string; type: LLVMIRType }[], usedArguments);

    switch (methodName)
    {
        case 'map':
            emitArrayPush(context, output!, [returned!], callbackReturn);
            break;
        case 'reduce':
            instructions().push({ kind: 'store', value: returned!, ptr: accumulator! });
            break;
        case 'filter':
        case 'some':
        case 'every':
        case 'findIndex':
        case 'find':
        {
            const truthy = returned ? emitTruthiness(returned, context) : undefined;
            if (!truthy)
                return context.reportRecoverableError(`The callback of Array.${methodName} must return a value`, expression.loc);
            const stopLabel = label('arr_stop'), continueLabel = label('arr_next');
            // filter: keep when true. some: stop at the first true. every: stop at the first false. findIndex: stop at the first true.
            const stopOn = methodName === 'every' ? 'false' : 'true';
            instructions().push({ kind: 'condbr', condition: truthy, thenLabel: stopOn === 'true' ? stopLabel : continueLabel, elseLabel: stopOn === 'true' ? continueLabel : stopLabel }, { kind: 'label', text: stopLabel });
            if (methodName === 'filter')
                emitArrayPush(context, output!, [element.value], elementType);
            else if (methodName === 'some')
                instructions().push({ kind: 'store', value: { kind: 'const-bool', value: true, type: i1Type }, ptr: accumulator! });
            else if (methodName === 'every')
                instructions().push({ kind: 'store', value: { kind: 'const-bool', value: false, type: i1Type }, ptr: accumulator! });
            else if (methodName === 'find')
                instructions().push({ kind: 'store', value: element.value, ptr: accumulator! });
            else
                instructions().push({ kind: 'store', value: indexAsNumber, ptr: accumulator! });
            // some / every / findIndex leave the loop; filter goes on
            instructions().push({ kind: 'br', label: methodName === 'filter' ? continueLabel : endLabel }, { kind: 'label', text: continueLabel });
            break;
        }
        default:
            break;
    }

    const next = ssa(i32Type);
    instructions().push({ kind: 'binop', op: 'add', result: next.name, type: i32Type, left: index.value, right: { kind: 'const-int', value: 1, type: i32Type } });
    instructions().push({ kind: 'store', value: next.value, ptr: indexSlot.value }, { kind: 'br', label: condLabel }, { kind: 'label', text: endLabel });

    if (output)
        return context.pass(output);
    if (accumulator)
    {
        const final = ssa(resultType);
        instructions().push({ kind: 'load', result: final.name, type: resultType, ptr: accumulator });
        return context.pass(convertResult(context, final.value, (context.getType(expression) ?? resultType) as LLVMIRType));
    }
    return context.pass({ kind: 'const-int', value: 0, type: i32Type });
}

/** `array.slice(start?, end?)`: a new array with the elements in [start, end) (negative indices are not supported) */
export function emitArraySlice(
    expression: Located & CallExpression<any, any>,
    array: LLVMIRValue,
    context: LLVMCodeGenContext,
    walker: ILLVMEmitPlugin,
): CompilerResult
{
    const elementType = arrayElementType(context, expression.source);
    if (!elementType)
        return context.reportRecoverableError('Unable to determine the element type for slice()', expression.loc);
    const instructions = () => context.currentBlock!.instructions;
    const ssa = (type: LLVMIRType): { name: string; value: LLVMIRValue } => { const name = context.nextSSA(); return { name, value: { kind: 'ssa', name, type } }; };

    const toIndex = (node: unknown): LLVMIRValue | CompilerResult =>
    {
        const emitted = walker.emit(node as ASTNode as LocatedASTNode, context, walker);
        if (!emitted.success || !isValue(emitted.output))
            return emitted.success ? context.reportRecoverableError('slice() bounds must be numbers', expression.loc) : emitted;
        return coerceNumeric(emitted.output, i32Type, context) ?? emitted.output;
    };
    const lengthField = emitArrayFieldPointer(context, array, 1, i32Type);
    const length = ssa(i32Type);
    instructions().push({ kind: 'load', result: length.name, type: i32Type, ptr: lengthField });

    let start: LLVMIRValue = { kind: 'const-int', value: 0, type: i32Type };
    let end: LLVMIRValue = length.value;
    if (expression.arguments[0])
    {
        const value = toIndex(expression.arguments[0]);
        if (!isValue(value as LLVMIRValue)) return value as CompilerResult;
        start = value as LLVMIRValue;
    }
    if (expression.arguments[1])
    {
        const value = toIndex(expression.arguments[1]);
        if (!isValue(value as LLVMIRValue)) return value as CompilerResult;
        end = value as LLVMIRValue;
    }

    const result = emitArrayValues(context, [], elementType);
    const dataField = emitArrayFieldPointer(context, array, 0, bytePointer);
    const dataRaw = ssa(bytePointer);
    instructions().push({ kind: 'load', result: dataRaw.name, type: bytePointer, ptr: dataField });
    const data = castArrayValue(context, dataRaw.value, { kind: 'ptr', to: elementType });
    const indexSlot = ssa({ kind: 'ptr', to: i32Type });
    instructions().push({ kind: 'alloca', result: indexSlot.name, type: i32Type });
    instructions().push({ kind: 'store', value: start, ptr: indexSlot.value });
    const condLabel = context.nextLabel('slice_cond'), bodyLabel = context.nextLabel('slice_body'), endLabel = context.nextLabel('slice_end');
    instructions().push({ kind: 'br', label: condLabel }, { kind: 'label', text: condLabel });
    const index = ssa(i32Type);
    instructions().push({ kind: 'load', result: index.name, type: i32Type, ptr: indexSlot.value });
    // i < end && i < length
    const beforeEnd = ssa(i1Type);
    instructions().push({ kind: 'icmp', result: beforeEnd.name, type: i32Type, cond: 'slt', left: index.value, right: end });
    const inRange = ssa(i1Type);
    instructions().push({ kind: 'icmp', result: inRange.name, type: i32Type, cond: 'slt', left: index.value, right: length.value });
    const both = ssa(i1Type);
    instructions().push({ kind: 'binop', op: 'and', result: both.name, type: i1Type, left: beforeEnd.value, right: inRange.value });
    instructions().push({ kind: 'condbr', condition: both.value, thenLabel: bodyLabel, elseLabel: endLabel }, { kind: 'label', text: bodyLabel });
    const elementPointer = ssa({ kind: 'ptr', to: elementType });
    instructions().push({ kind: 'gep', result: elementPointer.name, type: elementType, ptr: data, indices: [index.value] });
    const element = ssa(elementType);
    instructions().push({ kind: 'load', result: element.name, type: elementType, ptr: elementPointer.value });
    emitArrayPush(context, result, [element.value], elementType);
    const next = ssa(i32Type);
    instructions().push({ kind: 'binop', op: 'add', result: next.name, type: i32Type, left: index.value, right: { kind: 'const-int', value: 1, type: i32Type } });
    instructions().push({ kind: 'store', value: next.value, ptr: indexSlot.value }, { kind: 'br', label: condLabel }, { kind: 'label', text: endLabel });
    return context.pass(result);
}

/** `array.sort(compare)`: in place insertion sort (stable); `compare(a, b) > 0` moves `a` after `b`. Returns the array. */
function emitSort(
    context: LLVMCodeGenContext,
    array: LLVMIRValue,
    closure: LLVMIRValue,
    elementType: LLVMIRType,
    compareReturn: LLVMIRType,
    compareParameters: { name: string; type: LLVMIRType }[],
    expression: Located,
): CompilerResult
{
    const instructions = () => context.currentBlock!.instructions;
    const ssa = (type: LLVMIRType): { name: string; value: LLVMIRValue } => { const name = context.nextSSA(); return { name, value: { kind: 'ssa', name, type } }; };
    const label = (name: string): string => context.nextLabel(name);
    const int = (value: number): LLVMIRValue => ({ kind: 'const-int', value, type: i32Type });
    const load = (type: LLVMIRType, ptr: LLVMIRValue): LLVMIRValue => { const r = ssa(type); instructions().push({ kind: 'load', result: r.name, type, ptr }); return r.value; };
    const binop = (op: 'add' | 'sub', left: LLVMIRValue, right: LLVMIRValue): LLVMIRValue => { const r = ssa(i32Type); instructions().push({ kind: 'binop', op, result: r.name, type: i32Type, left, right }); return r.value; };
    const slot = (type: LLVMIRType, initial: LLVMIRValue): LLVMIRValue => { const r = ssa({ kind: 'ptr', to: type }); instructions().push({ kind: 'alloca', result: r.name, type }, { kind: 'store', value: initial, ptr: r.value }); return r.value; };
    const icmp = (cond: 'slt' | 'sge', left: LLVMIRValue, right: LLVMIRValue): LLVMIRValue => { const r = ssa(i1Type); instructions().push({ kind: 'icmp', result: r.name, type: i32Type, cond, left, right }); return r.value; };
    const at = (data: LLVMIRValue, index: LLVMIRValue): LLVMIRValue => { const r = ssa({ kind: 'ptr', to: elementType }); instructions().push({ kind: 'gep', result: r.name, type: elementType, ptr: data, indices: [index] }); return r.value; };

    const length = load(i32Type, emitArrayFieldPointer(context, array, 1, i32Type));
    const data = castArrayValue(context, load(bytePointer, emitArrayFieldPointer(context, array, 0, bytePointer)), { kind: 'ptr', to: elementType });
    const iSlot = slot(i32Type, int(1));
    const jSlot = slot(i32Type, int(0));
    const keySlot = slot(elementType, undefinedFor(elementType));

    const outerCond = label('sort_outer'), outerBody = label('sort_body'), innerCond = label('sort_inner'), innerCmp = label('sort_cmp'),
        innerShift = label('sort_shift'), innerDone = label('sort_place'), end = label('sort_end');
    instructions().push({ kind: 'br', label: outerCond }, { kind: 'label', text: outerCond });
    const i = load(i32Type, iSlot);
    instructions().push({ kind: 'condbr', condition: icmp('slt', i, length), thenLabel: outerBody, elseLabel: end }, { kind: 'label', text: outerBody });
    instructions().push({ kind: 'store', value: load(elementType, at(data, i)), ptr: keySlot });
    instructions().push({ kind: 'store', value: binop('sub', i, int(1)), ptr: jSlot }, { kind: 'br', label: innerCond }, { kind: 'label', text: innerCond });
    const j = load(i32Type, jSlot);
    instructions().push({ kind: 'condbr', condition: icmp('sge', j, int(0)), thenLabel: innerCmp, elseLabel: innerDone }, { kind: 'label', text: innerCmp });
    const current = load(elementType, at(data, j));
    const key = load(elementType, keySlot);
    const result = callClosure(context, closure, compareReturn, compareParameters, [current, key]);
    if (!result)
        return context.reportRecoverableError('The comparator of Array.sort must return a number', expression.loc);
    const asNumber = coerceNumeric(result, f64Type, context) ?? result;
    const greater = ssa(i1Type);
    instructions().push({ kind: 'fcmp', result: greater.name, type: f64Type, cond: 'ogt', left: asNumber, right: { kind: 'const-float', value: 0, type: f64Type } });
    instructions().push({ kind: 'condbr', condition: greater.value, thenLabel: innerShift, elseLabel: innerDone }, { kind: 'label', text: innerShift });
    const jShift = load(i32Type, jSlot);
    instructions().push({ kind: 'store', value: load(elementType, at(data, jShift)), ptr: at(data, binop('add', jShift, int(1))) });
    instructions().push({ kind: 'store', value: binop('sub', jShift, int(1)), ptr: jSlot }, { kind: 'br', label: innerCond }, { kind: 'label', text: innerDone });
    const jFinal = load(i32Type, jSlot);
    instructions().push({ kind: 'store', value: load(elementType, keySlot), ptr: at(data, binop('add', jFinal, int(1))) });
    const iNext = binop('add', load(i32Type, iSlot), int(1));
    instructions().push({ kind: 'store', value: iNext, ptr: iSlot }, { kind: 'br', label: outerCond }, { kind: 'label', text: end });
    return context.pass(array);
}
