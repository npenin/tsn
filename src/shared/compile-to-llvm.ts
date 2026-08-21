import type { Compiler } from '../compiler/compiler.js';
// import { DefaultPipelineContext, formatAnalysisError } from '../index.js';
import { type LLVMIRModule, type LLVMIRType } from '../llvm-adapter/llvm-ir-ast.js';
import { formatAnalysisError, type PipelineRunResult } from '../pipeline/types.js';
import { LLVMNodeRenderEngine } from '../llvm-adapter/serializer/index.js';
import { DefaultPipelineContext } from '../pipeline/context.js';
import { asFailure } from '../parser/parser.js';

function createLLVMSerializer(compiler: Compiler<LLVMIRType, LLVMIRModule>): LLVMNodeRenderEngine
{
    const engine = new LLVMNodeRenderEngine();
    engine.initialize(compiler.options.loader as any);
    return engine;
}

export function compileToLLVM(
    compiler: Compiler<LLVMIRType, LLVMIRModule>,
    source: string,
    options?: { baseDir?: string | undefined, failOnError?: boolean | undefined }
): PipelineRunResult<string>
{
    // Pass 1: AST → PipelineRunResult<LLVMIRModule>
    const result = compiler.compile(source, options?.baseDir);

    if (!result.success && options?.failOnError)
    {
        return asFailure(result);
    }

    else if (!result.output && options?.failOnError)
    {
        throw new Error('Compilation failed: No LLVM output generated');
    }

    // Pass 2: LLVMIRModule → PipelineRunResult<string>
    if (result.output)
    {
        const serializer = createLLVMSerializer(compiler);
        const pass2Result = serializer['llvm-serialize'](result.output as LLVMIRModule, new DefaultPipelineContext('llvm-serialize'));
        return {
            ...result,
            success: result.success && pass2Result.success,
            output: pass2Result.output,
            diagnostics: [...result.diagnostics, ...pass2Result.diagnostics],
        };
    }

    return { ...result, output: undefined };
}