import { DefaultPipelineContextWithScope, type ScopeInit } from '../pipeline/context.js';
import type { PhaseName, PipelineContext, PipelineDiagnostic } from '../pipeline/types.js';
import type { CodeGenContext } from '../shared/CodeGenContext.js';
import type { CompilationOptions, CompilationTarget } from './types.js';

// ============================================================================
// Statement Plugin Interface (extends existing pattern)
// ============================================================================

export abstract class CodeGenContextImpl<TIRBlock, TType>
    extends DefaultPipelineContextWithScope<'emit', TType>
    implements CodeGenContext<TIRBlock, TType>
{
    constructor(
        public readonly options: CompilationOptions<TType>,
        scopes: ScopeInit<TType>,
        executedPhases: { [key in PhaseName]?: PipelineContext<key> }
    )
    {
        super('emit', scopes, executedPhases);
    }

    public readonly diagnostics: PipelineDiagnostic[] = [];

    abstract target: CompilationTarget;
    scopeIdCounter: number = 0;
    currentBlock: TIRBlock | null = null;
}
