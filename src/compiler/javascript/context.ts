import { DefaultPipelineContext } from '../../pipeline/context.js';
import type { PipelineContext } from '../../pipeline/types.js';
import type { CodeGenContext } from '../../shared/CodeGenContext.js';
import { CompilationTarget, type CompilationOptions } from '../types.js';
import type { SourceCommentToken } from './source-map.js';

/** what is being printed: the `.js` or the `.d.ts` */
export type JavaScriptOutputKind = 'code' | 'declaration';

/** where the node being printed stands: the same node may print differently as a statement and as an expression */
export type JavaScriptPosition = 'statement' | 'expression';

export class JavaScriptContext extends DefaultPipelineContext<'emit'> implements CodeGenContext<null, unknown>
{
    readonly target = CompilationTarget.JavaScript;
    currentBlock = null;

    /** the text of the module being emitted, and its tokens (comments and literals are taken from it) */
    sourceText: string | undefined = undefined;
    tokens: readonly SourceCommentToken[] = [];

    outputKind: JavaScriptOutputKind = 'code';
    position: JavaScriptPosition = 'statement';
    /** indentation level of the statement being printed */
    depth = 0;
    /** the expression being printed stands alone: no parentheses needed around it */
    bare = false;

    /** whether the module has `export` statements, and the text of the declarations they export */
    hasExports = false;
    declarationText = '';

    constructor(readonly options: CompilationOptions<unknown>, executedPhases: PipelineContext<any>['executedPhases'])
    {
        super('emit', executedPhases);
    }
}
