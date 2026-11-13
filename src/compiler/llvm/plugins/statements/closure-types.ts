import { i8Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';

/** Function values are closures `{ i8* fn, i8* env }` (see closure.ts). */
export const bytePointer: LLVMIRType = { kind: 'ptr', to: i8Type };
export const closureStruct = { kind: 'struct' as const, name: 'class.Closure', fields: new Map<string, LLVMIRType>([['fn', bytePointer], ['env', bytePointer]]) };
export const closurePointer: LLVMIRType = { kind: 'ptr', to: closureStruct };

