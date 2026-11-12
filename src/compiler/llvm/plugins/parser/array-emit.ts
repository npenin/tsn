import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { NewExpression } from '../../../../parser/expressions/new-expression.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { i8Type, i32Type, isValue, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { lowerSemanticType, getSemanticType } from '../type-inference/inferred-type.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { LLVMEmitPlugin, type CompilerResult, type ILLVMEmitPlugin } from '../../emit-plugin.js';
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

function emitCall(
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

    const elementSize = elementType.kind === 'ptr' ? 8
        : elementType.kind === 'i8' || elementType.kind === 'u8' ? 1
            : 4;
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
        const item = emitCast(context, value, elementType);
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
        const loweredElementType = elementType?.kind === 'native'
            ? elementType.native
            : (firstElement ? context.getType(firstElement) : undefined) ?? i8Type;
        const elementSize = loweredElementType.kind === 'ptr' ? 8
            : loweredElementType.kind === 'i8' || loweredElementType.kind === 'u8' ? 1
                : 4;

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

            const item = itemResult.output.type.kind === loweredElementType.kind
                ? itemResult.output
                : emitCast(context, itemResult.output, loweredElementType);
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
    for (const value of values)
    {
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
        const elementSize = value.type.kind === 'ptr' ? 8
            : value.type.kind === 'i8' || value.type.kind === 'u8' ? 1
                : 4;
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
