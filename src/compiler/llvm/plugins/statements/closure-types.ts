import { i8Type, type LLVMIRModule, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';

/** Function values are closures `{ i8* fn, i8* env }` (see closure.ts). */
export const bytePointer: LLVMIRType = { kind: 'ptr', to: i8Type };
/**
 * `{ fn, env, flags }`. `flags` = 1 marks a METHOD closure (a method stored on a class prototype): its `env` slot is not used, a call through
 * an object property passes the receiver there instead (`callClosure` with a receiver), so one call site serves object-literal functions and methods.
 */
export const closureStruct = { kind: 'struct' as const, name: 'class.Closure', fields: new Map<string, LLVMIRType>([['fn', bytePointer], ['env', bytePointer], ['flags', { kind: 'i32' }]]) };
/** bytes of a closure object */
export const closureSize = 24;
export const closurePointer: LLVMIRType = { kind: 'ptr', to: closureStruct };


const mentionsClosure = (type: LLVMIRType | undefined): boolean =>
    type?.kind === 'ptr' ? type.to.kind === 'struct' && type.to.name === closureStruct.name || mentionsClosure(type.to)
        : type?.kind === 'function' ? mentionsClosure(type.returnType) || type.parameters.some(parameter => mentionsClosure(parameter.type))
            : false;

/** a module whose functions only take or return function values (no lambda, no call through one) still needs the struct it points to */
export function declareClosureTypeIfReferenced(module: LLVMIRModule): void
{
    if (module.globals.some(global => global.name === closureStruct.name))
        return;
    if (module.functions.some(func => mentionsClosure(func.returnType) || func.parameters.some(parameter => mentionsClosure(parameter.type))))
        module.globals.push({ kind: 'global', name: closureStruct.name, type: closureStruct });
}
