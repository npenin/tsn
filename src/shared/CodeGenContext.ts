import type { CompilationTarget, CompilationOptions } from '../compiler/types.js';
import type { PipelineContext } from '../pipeline/types.js';


export interface CodeGenContext<TIRBlock = unknown, TType = unknown>
    extends PipelineContext<'emit'>
{
    readonly target: CompilationTarget;
    readonly options: CompilationOptions<TType>;

    currentBlock: TIRBlock | null;
}
