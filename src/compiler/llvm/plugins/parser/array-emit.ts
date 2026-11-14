import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { f64Type, i1Type } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { NewExpression } from '../../../../parser/expressions/new-expression.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { i8Type, i32Type, isValue, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { lowerSemanticType, getSemanticType } from '../type-inference/inferred-type.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { LLVMEmitPlugin, type CompilerResult, type ILLVMEmitPlugin } from '../../emit-plugin.js';
import { coerceNumeric } from '../../numeric-coerce.js';
import { toSlot } from '../slots.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

const arrayStruct = {
    kind: 'struct',
    name: 'class.Array',
    fields: new Map<string, LLVMIRType>([
        ['data', { kind: 'ptr', to: i8Type }],
        ['length', i32Type],
    ]),
} as const;
const arrayPointer: LLVMIRType = { kind: 'ptr', to: arrayStruct };
const bytePointer: LLVMIRType = { kind: 'ptr', to: i8Type };

function ensureRuntimeFunction(context: LLVMCodeGenContext, name: string, returnType: LLVMIRType, parameters: LLVMIRType[]): void
{
    if (context.module.functions.some(func => func.name === name))
        return;

    context.module.functions.push({
        kind: 'function',
        name,
        returnType,
        parameters: parameters.map((type, index) => ({ name: `arg${index}`, type })),
        blocks: [],
        linkage: 'external',
    });
}

export function emitCall(
    context: LLVMCodeGenContext,
    name: string,
    returnType: LLVMIRType,
    args: LLVMIRValue[],
): LLVMIRValue
{
    const result = context.nextSSA();
    ensureRuntimeFunction(context, name, returnType, args.map(arg => arg.type));
    context.currentBlock!.instructions.push({
        kind: 'call',
        result,
        func: {
            kind: 'var',
            name: `@${name}`,
            type: {
                kind: 'function',
                returnType,
                parameters: args.map((arg, index) => ({ name: `arg${index}`, type: arg.type })),
            },
        },
        args,
        type: returnType,
    });
    return { kind: 'ssa', name: result, type: returnType };
}

/** Byte size of one array slot for an LLVM element type. */
export function sizeOfElement(type: LLVMIRType): number
{
    switch (type.kind)
    {
        case 'i1': case 'i8': case 'u8': return 1;
        case 'i16': case 'u16': return 2;
        case 'i32': case 'u32': case 'float': return 4;
        case 'i128': case 'u128': return 16;
        default: return 8; // i64, double, pointers
    }
}

/** Element type of the array expression `node`, from its semantic `T[]` type. */
export function arrayElementType(context: LLVMCodeGenContext, node: unknown): LLVMIRType | undefined
{
    const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
    if (!typeContext)
        return undefined;
    const semanticType = getSemanticType(typeContext, node as LocatedASTNode);
    const element = semanticType?.kind === 'typeRef' ? semanticType.typeArgs?.[0] : undefined;
    const lowered = element ? lowerSemanticType(element, typeContext) : undefined;
    return lowered?.kind === 'native' ? lowered.native : undefined;
}

/** Converts a value to the array's element type (numeric conversion, else bitcast). */
function coerceElement(context: LLVMCodeGenContext, value: LLVMIRValue, elementType: LLVMIRType): LLVMIRValue
{
    if (value.type.kind === elementType.kind && value.type.kind !== 'ptr')
        return value;
    return coerceNumeric(value, elementType, context) ?? emitCast(context, value, elementType);
}

function emitCast(context: LLVMCodeGenContext, value: LLVMIRValue, toType: LLVMIRType): LLVMIRValue
{
    if (value.type.kind === toType.kind
        && value.type.kind === 'ptr'
        && toType.kind === 'ptr'
        && (value.type.to === toType.to
            || value.type.to.kind === 'struct'
            && toType.to.kind === 'struct'
            && value.type.to.name === toType.to.name))
        return value;
    if (value.type.kind === toType.kind && value.type.kind !== 'ptr')
        return value;

    const result = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'cast',
        op: 'bitcast',
        result,
        value,
        toType,
    });
    return { kind: 'ssa', name: result, type: toType };
}

function emitFieldPointer(context: LLVMCodeGenContext, instance: LLVMIRValue, index: number, fieldType: LLVMIRType): LLVMIRValue
{
    // an array handed over by another module (a getter result, say) may be the first thing this module sees of `%class.Array`
    ensureArrayType(context);
    const result = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'gep',
        result,
        type: arrayStruct,
        ptr: instance,
        indices: [
            { kind: 'const-int', value: 0, type: i32Type },
            { kind: 'const-int', value: index, type: i32Type },
        ],
    });
    return { kind: 'ssa', name: result, type: { kind: 'ptr', to: fieldType } };
}

/** Declares the `%class.Array` type in the module (other struct types, e.g. Map / Set, refer to it). */
export function ensureArrayType(context: LLVMCodeGenContext): void
{
    if (!context.module.globals.some(global => global.name === arrayStruct.name))
        context.module.globals.push({ kind: 'global', name: arrayStruct.name, type: arrayStruct });
}

export function isLLVMArrayType(type: LLVMIRType | undefined): boolean
{
    return type?.kind === 'ptr' && type.to.kind === 'struct' && type.to.name === arrayStruct.name;
}

export function emitArrayValues(
    context: LLVMCodeGenContext,
    values: LLVMIRValue[],
    elementType: LLVMIRType = values[0]?.type ?? i8Type,
): LLVMIRValue
{
    ensureRuntimeFunction(context, 'calloc', bytePointer, [i32Type, i32Type]);
    if (!context.module.globals.some(global => global.name === arrayStruct.name))
    {
        context.module.globals.push({
            kind: 'global',
            name: arrayStruct.name,
            type: arrayStruct,
        });
    }

    const elementSize = sizeOfElement(elementType);
    const instance = emitCast(context, emitCall(context, 'calloc', bytePointer, [
        { kind: 'const-int', value: 1, type: i32Type },
        { kind: 'const-int', value: 16, type: i32Type },
    ]), arrayPointer);
    const data = emitCall(context, 'calloc', bytePointer, [
        { kind: 'const-int', value: values.length, type: i32Type },
        { kind: 'const-int', value: elementSize, type: i32Type },
    ]);

    context.currentBlock!.instructions.push({
        kind: 'store',
        value: data,
        ptr: emitFieldPointer(context, instance, 0, bytePointer),
    });
    context.currentBlock!.instructions.push({
        kind: 'store',
        value: { kind: 'const-int', value: values.length, type: i32Type },
        ptr: emitFieldPointer(context, instance, 1, i32Type),
    });

    const typedData = emitCast(context, data, { kind: 'ptr', to: elementType });
    values.forEach((value, index) =>
    {
        const item = coerceElement(context, value, elementType);
        const pointer = context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'gep',
            result: pointer,
            type: elementType,
            ptr: typedData,
            indices: [{ kind: 'const-int', value: index, type: i32Type }],
        });
        context.currentBlock!.instructions.push({
            kind: 'store',
            value: item,
            ptr: { kind: 'ssa', name: pointer, type: { kind: 'ptr', to: elementType } },
        });
    });
    return instance;
}

export class ArrayEmitPlugin extends LLVMEmitPlugin<Located & NewExpression<any>>
{
    can_emit(node: LocatedASTNode): node is Located & NewExpression<any>
    {
        return 'type' in node
            && node.type === ExpressionType.NewExpression
            && 'newType' in node
            && node.newType === '[';
    }

    emit(expression: Located & NewExpression<any>, context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        if (expression.newType !== '[')
            return context.reportRecoverableError('Only array literal emission is supported for this expression', expression.loc);

        const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
        const semanticType = getSemanticType(typeContext!, expression);
        const elementType = semanticType?.kind === 'typeRef' && semanticType.typeArgs?.[0]
            ? lowerSemanticType(semanticType.typeArgs[0], typeContext!)
            : undefined;
        const firstElement = expression.init[0]?.source as ExpressionLite | undefined;
        const inferredElementType = elementType?.kind === 'native'
            ? elementType.native
            : (firstElement ? context.getType(firstElement) : undefined) ?? i8Type;
        // an empty literal whose element type was never inferred (`void`): no elements yet, keep a pointer-sized slot
        // `["x", 5]`: elements of different types (an unlowerable union) are stored as slots, the layout of a tuple
        const mixedElements = semanticType?.kind === 'tuple' || semanticType?.kind === 'typeRef' && semanticType.typeArgs?.[0]?.kind === 'union' && !elementType;
        const loweredElementType = mixedElements || inferredElementType.kind === 'void' ? bytePointer : inferredElementType;
        const elementSize = sizeOfElement(loweredElementType);

        // `[...xs, 1, ...ys]`: built by appending
        if (expression.init.some(entry => (entry.source as { type?: string }).type === 'spread'))
        {
            const result = emitArrayValues(context, [], loweredElementType);
            for (const entry of expression.init)
            {
                const source = entry.source as unknown as { type?: string; source?: ASTNode; argument?: ASTNode };
                const isSpread = source.type === 'spread';
                const valueNode = (isSpread ? source.source ?? source.argument : entry.source) as unknown as LocatedASTNode;
                const emitted = walker.emit(valueNode, context, walker);
                if (!emitted?.success || !emitted.output || !isValue(emitted.output))
                    return context.reportRecoverableError('Array element did not produce an LLVM value', expression.loc);
                if (isSpread)
                    emitAppendAll(context, result, emitted.output, loweredElementType);
                else
                    emitArrayPush(context, result, [coerceElement(context, emitted.output, loweredElementType)], loweredElementType);
            }
            return context.pass(result);
        }

        ensureRuntimeFunction(context, 'calloc', bytePointer, [i32Type, i32Type]);

        if (!context.module.globals.some(global => global.name === arrayStruct.name))
        {
            context.module.globals.push({
                kind: 'global',
                name: arrayStruct.name,
                type: arrayStruct,
            });
        }

        const instance = emitCall(context, 'calloc', bytePointer, [
            { kind: 'const-int', value: 1, type: i32Type },
            { kind: 'const-int', value: 16, type: i32Type },
        ]);
        const typedInstance = emitCast(context, instance, arrayPointer);

        const data = emitCall(context, 'calloc', bytePointer, [
            { kind: 'const-int', value: expression.init.length, type: i32Type },
            { kind: 'const-int', value: elementSize, type: i32Type },
        ]);

        const dataField = emitFieldPointer(context, typedInstance, 0, bytePointer);
        context.currentBlock!.instructions.push({ kind: 'store', value: data, ptr: dataField });
        const lengthField = emitFieldPointer(context, typedInstance, 1, i32Type);
        context.currentBlock!.instructions.push({
            kind: 'store',
            value: { kind: 'const-int', value: expression.init.length, type: i32Type },
            ptr: lengthField,
        });

        const typedData = emitCast(context, data, { kind: 'ptr', to: loweredElementType });
        for (let index = 0; index < expression.init.length; index++)
        {
            const itemResult = walker.emit(expression.init[index]!.source as ASTNode as LocatedASTNode, context, walker);
            if (!itemResult?.success || !itemResult.output || !isValue(itemResult.output))
                return context.reportRecoverableError(`Array element ${index} did not produce an LLVM value`, expression.loc);

            let tupleElement = itemResult.output;
            if (semanticType?.kind === 'tuple' && typeContext)
            {
                // a literal `5` in a `[string, number]` slot must hold a double
                const declared = semanticType.elements[index]?.type;
                const lowered = declared ? lowerSemanticType(declared, typeContext) : undefined;
                if (lowered?.kind === 'native')
                    tupleElement = coerceNumeric(tupleElement, lowered.native, context) ?? tupleElement;
            }
            // `["z", 4]` without a tuple annotation: a `number` member of the union means numeric values are doubles
            if (mixedElements && semanticType?.kind === 'typeRef' && semanticType.typeArgs?.[0]?.kind === 'union'
                && semanticType.typeArgs[0].members.some(member => member.kind === 'primitive' && member.name === 'number'))
                tupleElement = coerceNumeric(tupleElement, f64Type, context) ?? tupleElement;
            const item = mixedElements ? toSlot(context, tupleElement) ?? tupleElement : coerceElement(context, itemResult.output, loweredElementType);
            const itemPointer = context.nextSSA();
            context.currentBlock!.instructions.push({
                kind: 'gep',
                result: itemPointer,
                type: loweredElementType,
                ptr: typedData,
                indices: [{ kind: 'const-int', value: index, type: i32Type }],
            });
            context.currentBlock!.instructions.push({
                kind: 'store',
                value: item,
                ptr: { kind: 'ssa', name: itemPointer, type: { kind: 'ptr', to: loweredElementType } },
            });
        }

        return context.pass(typedInstance);
    }
}

export function emitArrayFieldPointer(
    context: LLVMCodeGenContext,
    instance: LLVMIRValue,
    index: number,
    fieldType: LLVMIRType,
): LLVMIRValue
{
    return emitFieldPointer(context, instance, index, fieldType);
}

export function castArrayValue(
    context: LLVMCodeGenContext,
    value: LLVMIRValue,
    toType: LLVMIRType,
): LLVMIRValue
{
    return emitCast(context, value, toType);
}

export function emitArrayPush(
    context: LLVMCodeGenContext,
    instance: LLVMIRValue,
    values: LLVMIRValue[],
    elementType?: LLVMIRType,
): LLVMIRValue
{
    const dataField = emitFieldPointer(context, instance, 0, bytePointer);
    const lengthField = emitFieldPointer(context, instance, 1, i32Type);
    let dataName = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'load',
        result: dataName,
        type: bytePointer,
        ptr: dataField,
    });
    let data: LLVMIRValue = { kind: 'ssa', name: dataName, type: bytePointer };
    let lengthName = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'load',
        result: lengthName,
        type: i32Type,
        ptr: lengthField,
    });
    let length: LLVMIRValue = { kind: 'ssa', name: lengthName, type: i32Type };

    ensureRuntimeFunction(context, 'realloc', bytePointer, [bytePointer, i32Type]);
    for (const rawValue of values)
    {
        const value = elementType ? coerceElement(context, rawValue, elementType) : rawValue;
        const nextLengthName = context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'binop',
            op: 'add',
            result: nextLengthName,
            type: i32Type,
            left: length,
            right: { kind: 'const-int', value: 1, type: i32Type },
        });
        const nextLength: LLVMIRValue = { kind: 'ssa', name: nextLengthName, type: i32Type };
        const elementSize = sizeOfElement(value.type);
        const allocationSizeName = context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'binop',
            op: 'mul',
            result: allocationSizeName,
            type: i32Type,
            left: nextLength,
            right: { kind: 'const-int', value: elementSize, type: i32Type },
        });
        const resizedData = emitCall(context, 'realloc', bytePointer, [
            data,
            { kind: 'ssa', name: allocationSizeName, type: i32Type },
        ]);
        const typedData = emitCast(context, resizedData, { kind: 'ptr', to: value.type });
        const elementPointer = context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'gep',
            result: elementPointer,
            type: value.type,
            ptr: typedData,
            indices: [length],
        });
        context.currentBlock!.instructions.push({
            kind: 'store',
            value,
            ptr: { kind: 'ssa', name: elementPointer, type: { kind: 'ptr', to: value.type } },
        });
        context.currentBlock!.instructions.push({ kind: 'store', value: resizedData, ptr: dataField });
        context.currentBlock!.instructions.push({ kind: 'store', value: nextLength, ptr: lengthField });
        data = resizedData;
        length = nextLength;
    }

    return length;
}

/** `a.pop()`: shrinks the array by one and returns the removed element (undefined behaviour when empty). */
export function emitArrayPop(
    context: LLVMCodeGenContext,
    instance: LLVMIRValue,
    elementType: LLVMIRType,
): LLVMIRValue
{
    const dataField = emitFieldPointer(context, instance, 0, bytePointer);
    const lengthField = emitFieldPointer(context, instance, 1, i32Type);
    const data = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'load', result: data, type: bytePointer, ptr: dataField });
    const length = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'load', result: length, type: i32Type, ptr: lengthField });
    const newLength = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'binop', op: 'sub', result: newLength, type: i32Type,
        left: { kind: 'ssa', name: length, type: i32Type },
        right: { kind: 'const-int', value: 1, type: i32Type },
    });
    const typedData = emitCast(context, { kind: 'ssa', name: data, type: bytePointer }, { kind: 'ptr', to: elementType });
    const elementPointer = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'gep', result: elementPointer, type: elementType, ptr: typedData,
        indices: [{ kind: 'ssa', name: newLength, type: i32Type }],
    });
    const element = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'load', result: element, type: elementType,
        ptr: { kind: 'ssa', name: elementPointer, type: { kind: 'ptr', to: elementType } },
    });
    context.currentBlock!.instructions.push({ kind: 'store', value: { kind: 'ssa', name: newLength, type: i32Type }, ptr: lengthField });
    return { kind: 'ssa', name: element, type: elementType };
}

/** `dest.push(...source)`: appends every element of the array `source` to `dest` (inline loop) */
export function emitAppendAll(context: LLVMCodeGenContext, destination: LLVMIRValue, source: LLVMIRValue, elementType: LLVMIRType): void
{
    const instructions = () => context.currentBlock!.instructions;
    const ssa = (type: LLVMIRType): { name: string; value: LLVMIRValue } => { const name = context.nextSSA(); return { name, value: { kind: 'ssa', name, type } }; };
    const lengthField = emitArrayFieldPointer(context, source, 1, i32Type);
    const length = ssa(i32Type);
    instructions().push({ kind: 'load', result: length.name, type: i32Type, ptr: lengthField });
    const dataField = emitArrayFieldPointer(context, source, 0, bytePointer);
    const dataRaw = ssa(bytePointer);
    instructions().push({ kind: 'load', result: dataRaw.name, type: bytePointer, ptr: dataField });
    const data = castArrayValue(context, dataRaw.value, { kind: 'ptr', to: elementType });
    const indexSlot = ssa({ kind: 'ptr', to: i32Type });
    instructions().push({ kind: 'alloca', result: indexSlot.name, type: i32Type });
    instructions().push({ kind: 'store', value: { kind: 'const-int', value: 0, type: i32Type }, ptr: indexSlot.value });
    const condLabel = context.nextLabel('spread_cond'), bodyLabel = context.nextLabel('spread_body'), endLabel = context.nextLabel('spread_end');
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
    emitArrayPush(context, destination, [element.value], elementType);
    const next = ssa(i32Type);
    instructions().push({ kind: 'binop', op: 'add', result: next.name, type: i32Type, left: index.value, right: { kind: 'const-int', value: 1, type: i32Type } });
    instructions().push({ kind: 'store', value: next.value, ptr: indexSlot.value }, { kind: 'br', label: condLabel }, { kind: 'label', text: endLabel });
}

