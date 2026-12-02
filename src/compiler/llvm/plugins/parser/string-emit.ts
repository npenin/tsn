import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import { utf8Bytes } from '../../../../shared/utf8.js';
import type { Expression, ExpressionLite } from '../../../../parser/expressions/expression.js';

import { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { i1Type, i8Type, i32Type, type LLVMIRModule, type LLVMIRType, type LLVMIRValue, i64Type } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { stringHeader } from '../../object-header.js';
import { JsValues } from '../../../plugins/ecmascript/llvm.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

const bytePointerType: LLVMIRType = { kind: 'ptr', to: i8Type };
const uint8ArrayStruct: LLVMIRType = {
    kind: 'struct',
    name: 'class.Uint8Array',
    fields: new Map<string, LLVMIRType>([
        ['length', i32Type],
        ['data', bytePointerType],
    ]),
};
const ecmascriptStringStruct: LLVMIRType = {
    kind: 'struct',
    name: 'class.ECMAScriptString',
    fields: new Map<string, LLVMIRType>([
        ['header', i32Type],
        ['buffer', { kind: 'ptr', to: uint8ArrayStruct }],
        ['strLength', i32Type],
    ]),
};

function ensureExternalFunction(
    context: LLVMCodeGenContext,
    name: string,
    returnType: LLVMIRType,
    parameters: LLVMIRType[],
): void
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

function emitExternalCall(
    context: LLVMCodeGenContext,
    name: string,
    returnType: LLVMIRType,
    args: LLVMIRValue[],
): LLVMIRValue
{
    const parameters = args.map((arg, index) => ({ name: `arg${index}`, type: arg.type }));
    ensureExternalFunction(context, name, returnType, args.map(arg => arg.type));
    const result = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'call',
        result,
        func: {
            kind: 'var',
            name: `@${name}`,
            type: { kind: 'function', returnType, parameters },
        },
        args,
        type: returnType,
    });
    return { kind: 'ssa', name: result, type: returnType };
}

function emitPointerCast(context: LLVMCodeGenContext, value: LLVMIRValue, type: LLVMIRType): LLVMIRValue
{
    if (value.type.kind === 'ptr'
        && type.kind === 'ptr'
        && value.type.to.kind === 'struct'
        && type.to.kind === 'struct'
        && value.type.to.name === type.to.name)
        return value;

    const result = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'cast',
        op: 'bitcast',
        result,
        value,
        toType: type,
    });
    return { kind: 'ssa', name: result, type };
}

function emitFieldPointer(
    context: LLVMCodeGenContext,
    instance: LLVMIRValue,
    structType: LLVMIRType,
    index: number,
    fieldType: LLVMIRType,
): LLVMIRValue
{
    const result = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'gep',
        result,
        type: structType,
        ptr: instance,
        indices: [
            { kind: 'const-int', value: 0, type: i32Type },
            { kind: 'const-int', value: index, type: i32Type },
        ],
    });
    return { kind: 'ssa', name: result, type: { kind: 'ptr', to: fieldType } };
}

const literalCaches = new WeakMap<LLVMIRModule, Map<string, string>>();

/**
 * A string literal is one object per text and module, built the first time the code that holds it runs (strings are never changed in
 * place: a text is extended only into room that no other string covers). Building it again at each evaluation, as it once was, took
 * three allocations and a copy every time `kind === 'primitive'` ran.
 */
export function emitECMAScriptStringLiteral(expression: ConstantExpression<string>, context: LLVMCodeGenContext): LLVMIRValue
{
    let names = literalCaches.get(context.module);
    if (!names)
        literalCaches.set(context.module, names = new Map());
    const text = String(expression.value);
    let globalName = names.get(text);
    const stringPointer = (): LLVMIRType => ({ kind: 'ptr', to: ecmascriptStringStruct });
    if (!globalName)
    {
        globalName = `strlit_${names.size}`;
        names.set(text, globalName);
        context.module.globals.push({ kind: 'global', name: globalName, type: stringPointer(), linkage: 'internal' });
    }
    const instructions = () => context.currentBlock!.instructions;
    const pointerType = stringPointer();
    const cachedValue = context.nextSSA();
    instructions().push({ kind: 'load', result: cachedValue, type: pointerType, ptr: { kind: 'var', name: `@${globalName}`, type: { kind: 'ptr', to: pointerType } } });
    const slot = context.nextSSA();
    instructions().push({ kind: 'alloca', result: slot, type: pointerType });
    const slotValue: LLVMIRValue = { kind: 'ssa', name: slot, type: { kind: 'ptr', to: pointerType } };
    instructions().push({ kind: 'store', value: { kind: 'ssa', name: cachedValue, type: pointerType }, ptr: slotValue });
    const missing = context.nextSSA();
    instructions().push({ kind: 'icmp', result: missing, type: pointerType, cond: 'eq', left: { kind: 'ssa', name: cachedValue, type: pointerType }, right: { kind: 'const-null', type: pointerType } });
    const makeLabel = context.nextLabel('str_make');
    const haveLabel = context.nextLabel('str_have');
    instructions().push({ kind: 'condbr', condition: { kind: 'ssa', name: missing, type: i1Type }, thenLabel: makeLabel, elseLabel: haveLabel }, { kind: 'label', text: makeLabel });
    const built = buildECMAScriptStringLiteral(expression, context);
    instructions().push({ kind: 'store', value: built, ptr: { kind: 'var', name: `@${globalName}`, type: { kind: 'ptr', to: pointerType } } });
    instructions().push({ kind: 'store', value: built, ptr: slotValue });
    instructions().push({ kind: 'br', label: haveLabel }, { kind: 'label', text: haveLabel });
    const result = context.nextSSA();
    instructions().push({ kind: 'load', result, type: pointerType, ptr: slotValue });
    return { kind: 'ssa', name: result, type: pointerType };
}

function buildECMAScriptStringLiteral(expression: ConstantExpression<string>, context: LLVMCodeGenContext): LLVMIRValue
{
    for (const { name, type } of [
        { name: 'class.Uint8Array', type: uint8ArrayStruct },
        { name: 'class.ECMAScriptString', type: ecmascriptStringStruct },
    ])
    {
        if (!context.module.globals.some(global => global.name === name))
        {
            context.module.globals.push({
                kind: 'global',
                name,
                type,
            });
        }
    }

    const bytes = utf8Bytes(expression.value);
    const globalName = context.nextLabel('ecmascript_string_data');
    const arrayType: LLVMIRType = { kind: 'array', elementType: i8Type, count: Math.max(bytes.length, 1) };
    context.module.globals.push({
        kind: 'global',
        name: globalName,
        type: arrayType,
        value: { kind: 'const-string', value: bytes.length === 0 ? '\0' : expression.value, type: arrayType },
        isConst: true,
        linkage: 'internal',
    });

    const globalData = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'gep',
        result: globalData,
        type: arrayType,
        ptr: { kind: 'var', name: `@${globalName}`, type: { kind: 'ptr', to: arrayType } },
        indices: [
            { kind: 'const-int', value: 0, type: i32Type },
            { kind: 'const-int', value: 0, type: i32Type },
        ],
    });

    const allocatedArray = emitPointerCast(context, emitExternalCall(context, 'calloc', bytePointerType, [
        { kind: 'const-int', value: 1, type: i32Type },
        { kind: 'const-int', value: 16, type: i32Type },
    ]), { kind: 'ptr', to: uint8ArrayStruct });
    const allocatedString = emitPointerCast(context, emitExternalCall(context, 'calloc', bytePointerType, [
        { kind: 'const-int', value: 1, type: i32Type },
        { kind: 'const-int', value: 24, type: i32Type },
    ]), { kind: 'ptr', to: ecmascriptStringStruct });
    const data = emitExternalCall(context, 'calloc', bytePointerType, [
        { kind: 'const-int', value: Math.max(bytes.length, 1), type: i32Type },
        { kind: 'const-int', value: 1, type: i32Type },
    ]);

    ensureExternalFunction(context, 'memcpy', bytePointerType, [bytePointerType, bytePointerType, i32Type]);
    emitExternalCall(context, 'memcpy', bytePointerType, [
        data,
        { kind: 'ssa', name: globalData, type: bytePointerType },
        { kind: 'const-int', value: bytes.length, type: i32Type },
    ]);

    context.currentBlock!.instructions.push(
        {
            kind: 'store',
            value: { kind: 'const-int', value: bytes.length, type: i32Type },
            ptr: emitFieldPointer(context, allocatedArray, uint8ArrayStruct, 0, i32Type),
        },
        {
            kind: 'store',
            value: data,
            ptr: emitFieldPointer(context, allocatedArray, uint8ArrayStruct, 1, bytePointerType),
        },
        {
            kind: 'store',
            value: allocatedArray,
            ptr: emitFieldPointer(context, allocatedString, ecmascriptStringStruct, 1, { kind: 'ptr', to: uint8ArrayStruct }),
        },
        {
            kind: 'store',
            // an embedded or trailing `\0` is a character like any other, as in ECMAScript
            value: { kind: 'const-int', value: Array.from(expression.value as string).length, type: i32Type },
            ptr: emitFieldPointer(context, allocatedString, ecmascriptStringStruct, 2, i32Type),
        },
        {
            kind: 'store',
            value: { kind: 'const-int', value: stringHeader, type: i32Type },
            ptr: emitFieldPointer(context, allocatedString, ecmascriptStringStruct, 0, i32Type),
        },
    );

    return allocatedString;
}

export class StringLiteralEmitPlugin extends LLVMEmitPlugin<Located & ConstantExpression<string>>
{
    readonly precedence = 1;

    can_emit(expression: LocatedASTNode): expression is Located & ConstantExpression<string>
    {
        return 'type' in expression && expression.type === 'const' && typeof (expression as Located & ConstantExpression<any>).value === 'string';
    }

    emit(expression: Located & ConstantExpression<string>, context: LLVMCodeGenContext): CompilerResult
    {
        if ((expression as ConstantExpression<string> & { ecmascriptStringLiteral?: boolean }).ecmascriptStringLiteral)
            return context.pass(emitECMAScriptStringLiteral(expression, context));

        const globalName = context.nextLabel('str_data');
        const strValue = expression.value;
        if ((expression as ConstantExpression<string> & { llvmCString?: boolean }).llvmCString)
        {
            const bytes = utf8Bytes(`${strValue}\0`);
            const arrayType = { kind: 'array' as const, elementType: i8Type, count: bytes.length };
            const cStringValue = `${strValue}\0`;
            context.module.globals.push({
                kind: 'global',
                name: globalName,
                type: arrayType,
                value: { kind: 'const-string', value: cStringValue, type: arrayType },
                isConst: true,
                linkage: 'internal',
            });

            const dataPtr = context.nextSSA();
            context.currentBlock!.instructions.push({
                kind: 'gep',
                result: dataPtr,
                type: arrayType,
                ptr: { kind: 'var', name: `@${globalName}`, type: { kind: 'ptr', to: arrayType } },
                indices: [
                    { kind: 'const-int', value: 0, type: i32Type },
                    { kind: 'const-int', value: 0, type: i32Type }
                ]
            });
            return context.pass({ kind: 'ssa', name: dataPtr, type: { kind: 'cstring' } });
        }

        // A string value is an ECMAScriptString object at runtime: build it inline.
        return context.pass(emitECMAScriptStringLiteral(expression, context));
    }
}
