import type { Statement } from '../../parser/statements/index.js';
import type { LocatedASTNode } from '../../shared/extensions.js';
import type { PipelineRunResult } from '../../pipeline/types.js';
import { EmitPlugin } from '../llvm/emit-plugin.js';
import type { JavaScriptCodeGenerator } from './code-generator.js';
import type { JavaScriptContext } from './context.js';
import { sourceMapEntriesForText, type SourceMapEntry } from './source-map.js';

/**
 * Emit phase plugin of the JavaScript target: prints one kind of node.
 * Sub-nodes are printed through the generator (`root.expression`, `root.statement`, `root.declaration`),
 * so that another extension can add or replace the printing of any kind of node.
 */
export abstract class JavaScriptEmitPlugin<TInput extends LocatedASTNode = LocatedASTNode>
    extends EmitPlugin<string, TInput, JavaScriptContext, any>
{
    abstract matches(node: LocatedASTNode): node is TInput;

    abstract override emit(node: TInput, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>;
}

/** prints an expression */
export abstract class JavaScriptExpressionPlugin<TInput = LocatedASTNode> extends JavaScriptEmitPlugin<TInput & LocatedASTNode>
{
    can_emit(node: LocatedASTNode, context: JavaScriptContext): boolean
    {
        return context.position === 'expression' && !!node && typeof node === 'object' && this.matches(node);
    }
}

/** prints the code of a statement */
export abstract class JavaScriptStatementPlugin<TInput = LocatedASTNode> extends JavaScriptEmitPlugin<TInput & LocatedASTNode>
{
    can_emit(node: LocatedASTNode, context: JavaScriptContext): boolean
    {
        return context.position === 'statement' && context.outputKind === 'code' && this.matches(node);
    }

    /** the source map entries of a top level statement printed as `text` at `line`; `undefined`: one entry for its start */
    sourceMappings(_statement: Statement, _node: Statement, _text: string, _line: number, _context: JavaScriptContext, _root: JavaScriptCodeGenerator): SourceMapEntry[] | undefined
    {
        return undefined;
    }

    /** same, for a statement that is exported (`exportedText` starts with `export`) */
    exportedSourceMappings(_statement: Statement, _node: Statement, _exportedText: string, _line: number, _context: JavaScriptContext): SourceMapEntry[] | undefined
    {
        return undefined;
    }

    /** the source file to map the comments before the statement to; `undefined`: they are not mapped */
    commentSource(_statement: Statement): string | undefined
    {
        return undefined;
    }
}

/** prints the declaration (`.d.ts`) of a statement; a statement no plugin matches declares nothing */
export abstract class JavaScriptDeclarationPlugin<TInput = LocatedASTNode> extends JavaScriptEmitPlugin<TInput & LocatedASTNode>
{
    can_emit(node: LocatedASTNode, context: JavaScriptContext): boolean
    {
        return context.position === 'statement' && context.outputKind === 'declaration' && this.matches(node);
    }

    /** whether the statement is declared even when it is not exported */
    declaresWithoutExport(): boolean
    {
        return false;
    }

    /** the source map entries of a top level declaration printed as `text` at `line`; `undefined`: one entry for its start */
    sourceMappings(statement: Statement, _node: Statement, text: string, line: number, context: JavaScriptContext, _root: JavaScriptCodeGenerator): SourceMapEntry[] | undefined
    {
        return sourceMapEntriesForText(statement, text, line, context.sourceText, context.tokens) ?? [];
    }

    /** the source file to map the comments before the declaration to; `undefined`: they are not mapped */
    commentSource(_statement: Statement): string | undefined
    {
        return undefined;
    }
}
