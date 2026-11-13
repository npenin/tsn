import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import { i32Type, i8Type, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { emitCall, castArrayValue } from '../parser/array-emit.js';
import { fromSlot, toSlot } from '../parser/collection-emit.js';
import { isSlotType } from '../erasure.js';

/**
 * Function values (lambdas, function expressions, callbacks) are closures: a heap object
 * `{ i8* fn, i8* env }`. `fn` takes the environment as its hidden first argument; `env` is an array
 * of pointer-sized slots holding the captured variables (captured by value).
 */
export const bytePointer: LLVMIRType = { kind: 'ptr', to: i8Type };
export const closureStruct = { kind: 'struct' as const, name: 'class.Closure', fields: new Map<string, LLVMIRType>([['fn', bytePointer], ['env', bytePointer]]) };
export const closurePointer: LLVMIRType = { kind: 'ptr', to: closureStruct };

export function ensureClosureType(context: LLVMCodeGenContext): void
{
    if (!context.module.globals.some(global => global.name === closureStruct.name))
        context.module.globals.push({ kind: 'global', name: closureStruct.name, type: closureStruct });
}

const cast = (context: LLVMCodeGenContext, op: 'bitcast', value: LLVMIRValue, toType: LLVMIRType): LLVMIRValue =>
{
    const result = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'cast', op, result, value, toType });
    return { kind: 'ssa', name: result, type: toType };
};

function fieldPointer(context: LLVMCodeGenContext, closure: LLVMIRValue, index: number, type: LLVMIRType): LLVMIRValue
{
    const result = context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'gep', result, type: closureStruct, ptr: closure,
        indices: [{ kind: 'const-int', value: 0, type: i32Type }, { kind: 'const-int', value: index, type: i32Type }],
    });
    return { kind: 'ssa', name: result, type: { kind: 'ptr', to: type } };
}

/** `{ fn, env }` for a lifted function and its captured slots (already converted to slots) */
export function emitClosure(context: LLVMCodeGenContext, fn: { name: string; returnType: LLVMIRType; parameters: { name: string; type: LLVMIRType }[] }, slots: LLVMIRValue[]): LLVMIRValue
{
    ensureClosureType(context);
    let env: LLVMIRValue = { kind: 'const-null', type: bytePointer };
    if (slots.length)
    {
        env = emitCall(context, 'calloc', bytePointer, [
            { kind: 'const-int', value: slots.length, type: i32Type },
            { kind: 'const-int', value: 8, type: i32Type },
        ]);
        const table = cast(context, 'bitcast', env, { kind: 'ptr', to: bytePointer });
        slots.forEach((slot, i) =>
        {
            const entry = context.nextSSA();
            context.currentBlock!.instructions.push({ kind: 'gep', result: entry, type: bytePointer, ptr: table, indices: [{ kind: 'const-int', value: i, type: i32Type }] });
            context.currentBlock!.instructions.push({ kind: 'store', value: slot, ptr: { kind: 'ssa', name: entry, type: { kind: 'ptr', to: bytePointer } } });
        });
    }
    const raw = emitCall(context, 'calloc', bytePointer, [
        { kind: 'const-int', value: 1, type: i32Type },
        { kind: 'const-int', value: 16, type: i32Type },
    ]);
    const closure = castArrayValue(context, raw, closurePointer);
    const functionPointer: LLVMIRType = { kind: 'ptr', to: { kind: 'function', returnType: fn.returnType, parameters: fn.parameters } };
    const asBytes = cast(context, 'bitcast', { kind: 'var', name: fn.name, type: functionPointer }, bytePointer);
    context.currentBlock!.instructions.push({ kind: 'store', value: asBytes, ptr: fieldPointer(context, closure, 0, bytePointer) });
    context.currentBlock!.instructions.push({ kind: 'store', value: env, ptr: fieldPointer(context, closure, 1, bytePointer) });
    return closure;
}

/** Inside a lifted function: the value of captured slot `index` as `type` */
export function loadCapture(context: LLVMCodeGenContext, env: LLVMIRValue, index: number, type: LLVMIRType): LLVMIRValue
{
    const table = cast(context, 'bitcast', env, { kind: 'ptr', to: bytePointer });
    const entry = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'gep', result: entry, type: bytePointer, ptr: table, indices: [{ kind: 'const-int', value: index, type: i32Type }] });
    const slot = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'load', result: slot, type: bytePointer, ptr: { kind: 'ssa', name: entry, type: { kind: 'ptr', to: bytePointer } } });
    const slotValue: LLVMIRValue = { kind: 'ssa', name: slot, type: bytePointer };
    return isSlotType(type) ? slotValue : fromSlot(context, slotValue, type) ?? slotValue;
}

export const captureSlot = (context: LLVMCodeGenContext, value: LLVMIRValue): LLVMIRValue => toSlot(context, value) ?? value;

/** `closure(args)`: load `fn` and `env`, call `fn(env, args...)` */
export function callClosure(context: LLVMCodeGenContext, closure: LLVMIRValue, returnType: LLVMIRType, parameters: { name: string; type: LLVMIRType }[], args: LLVMIRValue[]): LLVMIRValue | undefined
{
    const fnField = fieldPointer(context, closure, 0, bytePointer);
    const rawFn = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'load', result: rawFn, type: bytePointer, ptr: fnField });
    const envField = fieldPointer(context, closure, 1, bytePointer);
    const env = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'load', result: env, type: bytePointer, ptr: envField });
    const functionType = { kind: 'function' as const, returnType, parameters: [{ name: '__env', type: bytePointer }, ...parameters] };
    const callee = cast(context, 'bitcast', { kind: 'ssa', name: rawFn, type: bytePointer }, { kind: 'ptr', to: functionType });
    const result = returnType.kind === 'void' ? undefined : context.nextSSA();
    context.currentBlock!.instructions.push({
        kind: 'call', ...(result ? { result } : {}),
        func: { kind: 'ssa', name: (callee as { name: string }).name, type: callee.type },
        args: [{ kind: 'ssa', name: env, type: bytePointer }, ...args], type: returnType,
    });
    return result ? { kind: 'ssa', name: result, type: returnType } : undefined;
}

/** identifiers used in `node` (`referenced`) and names it declares itself (`declared`: locals, nested parameters) */
export function collectNames(node: unknown, declared: Set<string>, referenced: Set<string>, seen = new Set<object>()): void
{
    if (typeof node !== 'object' || node === null || seen.has(node))
        return;
    seen.add(node);
    const candidate = node as { type?: string; statementKind?: string; name?: unknown; parameters?: { name?: unknown }[] };
    if (candidate.type === 'param' && typeof candidate.name === 'string')
        referenced.add(candidate.name);
    if (candidate.statementKind === 'variable-declaration' && typeof candidate.name === 'string')
        declared.add(candidate.name);
    if (candidate.type === 'function-declaration')
        for (const param of candidate.parameters ?? [])
            if (typeof param.name === 'string')
                declared.add(param.name);
    for (const child of Array.isArray(node) ? node : Object.values(node))
        collectNames(child, declared, referenced, seen);
}

/** names of variables some lambda inside `node` uses from outside itself: these must live on the heap */
export function capturedByLambdas(node: unknown, seen = new Set<object>()): Set<string>
{
    const result = new Set<string>();
    const visit = (value: unknown): void =>
    {
        if (typeof value !== 'object' || value === null || seen.has(value))
            return;
        seen.add(value);
        const candidate = value as { type?: string; name?: unknown; parameters?: { name?: unknown }[]; body?: unknown };
        if (candidate.type === 'function-declaration' && typeof candidate.name === 'string' && candidate.name.startsWith('anonymous<'))
        {
            const declared = new Set<string>((candidate.parameters ?? []).map(parameter => String(parameter.name)));
            const referenced = new Set<string>();
            collectNames(candidate.body, declared, referenced);
            for (const name of referenced)
                if (!declared.has(name))
                    result.add(name);
        }
        for (const child of Array.isArray(value) ? value : Object.values(value))
            visit(child);
    };
    visit(node);
    return result;
}

/**
 * A named function used as a value (`const f = twice`, `apply(twice, 3)`): a closure around a thunk
 * `name.__thunk(env, params...)` that forwards to the function.
 */
export function emitFunctionValue(context: LLVMCodeGenContext, name: string, returnType: LLVMIRType, parameters: { name: string; type: LLVMIRType }[]): LLVMIRValue
{
    const thunkName = `${name}.__thunk`;
    const thunkParameters = parameters.map((parameter, i) => ({ name: `a${i}`, type: parameter.type }));
    if (!context.module.functions.some(func => func.name === thunkName))
    {
        const entry = { kind: 'block' as const, label: `${thunkName}_entry`, instructions: [] as import('../../../../llvm-adapter/llvm-ir-ast.js').LLVMIRInstruction[] };
        context.module.functions.push({
            kind: 'function', name: thunkName, returnType,
            parameters: [{ name: '__env', type: bytePointer }, ...thunkParameters],
            blocks: [entry],
        });
        const outer = context.currentBlock;
        context.currentBlock = entry;
        try
        {
            const args = thunkParameters.map(parameter => ({ kind: 'ssa' as const, name: parameter.name, type: parameter.type }));
            const result = returnType.kind === 'void' ? undefined : context.nextSSA();
            entry.instructions.push({
                kind: 'call', ...(result ? { result } : {}),
                func: { kind: 'var', name, type: { kind: 'function', returnType, parameters } },
                args, type: returnType,
            });
            entry.instructions.push(result ? { kind: 'ret', value: { kind: 'ssa', name: result, type: returnType } } : { kind: 'ret' });
        }
        finally
        {
            context.currentBlock = outer;
        }
    }
    return emitClosure(context, { name: thunkName, returnType, parameters: [{ name: '__env', type: bytePointer }, ...thunkParameters] }, []);
}
