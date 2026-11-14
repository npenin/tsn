import type { LLVMIRFunction } from '../../../llvm-adapter/llvm-ir-ast.js';
import type { LLVMCodeGenContext } from '../codeGenContext.js';

/**
 * A leaf module that breaks an import cycle: low-level emit helpers (`any` boxing, truthiness, ...) need
 * `ensureFunctionDeclared` (statements/vtable.ts), which in turn imports most of the emitters. vtable.ts registers
 * itself here when it loads; the helpers call through this holder.
 */
type RuntimeDeclarer = (context: LLVMCodeGenContext, name: string) => LLVMIRFunction | undefined;

let declarer: RuntimeDeclarer | undefined;

export function setRuntimeDeclarer(implementation: RuntimeDeclarer): void
{
    declarer = implementation;
}

export function declareRuntimeFunction(context: LLVMCodeGenContext, name: string): LLVMIRFunction | undefined
{
    return declarer?.(context, name);
}
