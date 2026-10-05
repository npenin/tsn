/**
 * Core type definitions for the extensible compiler.
 * Integrates with existing expression system.
 * 
 * NOTE: This file is generator-agnostic. LLVM-specific type information
 * (llvmType field) is optional and handled by the LLVM extension.
 */

import type { Program } from "../parser/statements/index.js";
import type { PhaseName, PipelineRunResult } from "../pipeline/types.js";
import type { ExtensionLoader } from "../shared/extension-loader.js";
import type { OperatorRegistry } from "../shared/operator-registry.js";
import type { CompiledModuleInfo } from "./semantic/plugins/resolve-import/root.js";
import type { Type } from "./semantic/plugins/type-inference/_types.js";


// Type alias for statement results (LLVM-specific, for backwards compatibility)
// This should eventually be moved to the LLVM extension
export interface LLVMStatementResult
{
    hasTerminator: boolean;
    value?: string;
}

// ============================================================================
// Compilation Target
// ============================================================================

export enum CompilationTarget
{
    /** WebAssembly for browser/web runtime */
    Web = 'web',
    /** Native x86_64 executable */
    X64 = 'x64',
    /** Native ARM64 executable */
    ARM64 = 'arm64',
    /** LLVM IR (intermediate) */
    LLVM_IR = 'llvm-ir',
}

export interface CompilationOptions<Kind>
{
    target: CompilationTarget;
    optimize?: boolean;
    debug: boolean;
    outputPath?: string | undefined;
    loader: ExtensionLoader<Kind>;
    /** Generate script mode (main function) */
    isScript?: boolean;
    /** Entry point function name (default: 'main') */
    entryPoint?: string;
    phases: PhaseName[];
    source: string;
    operators?: OperatorRegistry<Kind>
    compiledModules?: Map<string, PipelineRunResult<CompiledModuleInfo<Kind>>>;
}
