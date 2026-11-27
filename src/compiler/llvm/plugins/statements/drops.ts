/**
 * Releases the locals the ownership analysis marked (`ownershipDrop`). Without the ownership extension nothing is
 * marked and none of this emits anything.
 */
import { i32Type, i8Type, isValue, llvmVoidType, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { LLVMEmitPlugin } from '../../emit-plugin.js';
import { castArrayValue, emitCall, ensureRuntimeFunction } from '../parser/array-emit.js';

const bytePointer: LLVMIRType = { kind: 'ptr', to: i8Type };

/** `free(value)`; a moved-out local holds null, which `free` ignores */
function emitFree(context: LLVMCodeGenContext, value: LLVMIRValue): void
{
    const raw = castArrayValue(context, value, bytePointer);
    ensureRuntimeFunction(context, 'free', llvmVoidType, [bytePointer]);
    context.currentBlock!.instructions.push({
        kind: 'call',
        func: { kind: 'var', name: '@free', type: { kind: 'function', returnType: llvmVoidType, parameters: [{ name: 'ptr', type: bytePointer }] } },
        args: [raw],
        type: llvmVoidType,
    });
}

export function releaseLocal(context: LLVMCodeGenContext, walker: LLVMEmitPlugin, name: string, loc: unknown): void
{
    const value = walker.emit(Object.assign(new ParameterExpression(name), { loc }) as unknown as LocatedASTNode, context, walker);
    if (!value.success || !isValue(value.output))
        context.reportRecoverableError(`Cannot release '${name}'`);
    else
        emitFree(context, value.output);
}

/** Frees the live owned locals of the scopes from `depth` inwards, in reverse declaration order. */
export function emitDrops(context: LLVMCodeGenContext, walker: LLVMEmitPlugin, depth: number, loc: unknown): void
{
    for (let scope = context.dropScopes.length - 1; scope >= depth; scope--)
        for (const name of [...context.dropScopes[scope]!].reverse())
            releaseLocal(context, walker, name, loc);
}

/** A new instance with the same bits as `source` (a value of a `copy` class) */
function emitCopy(context: LLVMCodeGenContext, source: LLVMIRValue & { type: { kind: 'ptr', to: LLVMIRType } }): LLVMIRValue
{
    const structType = source.type.to;
    const sizePointer = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'gep', result: sizePointer, type: structType, ptr: { kind: 'const-null', type: source.type }, indices: [{ kind: 'const-int', value: 1, type: i32Type }] });
    const size = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'cast', op: 'ptrtoint', result: size, value: { kind: 'ssa', name: sizePointer, type: source.type }, toType: i32Type });
    const raw = emitCall(context, 'calloc', bytePointer, [{ kind: 'const-int', value: 1, type: i32Type }, { kind: 'ssa', name: size, type: i32Type }]);
    const copy = castArrayValue(context, raw, source.type);
    const contents = context.nextSSA();
    context.currentBlock!.instructions.push({ kind: 'load', result: contents, type: structType, ptr: source as never });
    context.currentBlock!.instructions.push({ kind: 'store', value: { kind: 'ssa', name: contents, type: structType }, ptr: copy as never });
    return copy;
}

/** What the analysis asked for on a use of local `name`, whose value `value` was just loaded */
export function emitOwnershipUse(context: LLVMCodeGenContext, use: 'move' | 'copy' | 'drop', name: string, value: LLVMIRValue): LLVMIRValue
{
    if (use === 'copy')
        return emitCopy(context, value as never);
    if (use === 'drop')
        emitFree(context, value);
    // the slot no longer owns anything: this is the drop flag of a conditionally moved local
    context.currentBlock!.instructions.push({
        kind: 'store',
        value: { kind: 'const-null', type: value.type },
        ptr: { kind: 'ssa', name: context.getVariableSSA(name)!, type: { kind: 'ptr', to: value.type } },
    });
    return value;
}
