import type { Operator } from "../compiler/semantic/plugins/type-inference/_types.js";
import type { ExpressionLite } from "../parser/expressions/expression.js";
import type { ParseContext, Parser } from "../parser/parser.js";
import { StringCursor } from "../parser/string-cursor.js";
import type { Statement } from "../parser/statements/index.js";
import type { IsSupported, NoPhaseSupport, PhaseSupport, PipelineContext, PipelineRunResult, SupportedWalk } from "../pipeline/types.js";
import type { ASTNode, Located, LocatedASTNode, MaybeLocated } from "./extensions.js";
import type { MatchingOperator } from "./operator-registry.js";

export type WithSpan<T> = T & { span: { line: number, column: number } };

/**
 * Parser phase plugin: TransformPlugin<StringCursor, ASTNode, Parser>
 *
 * Takes a StringCursor as input and outputs an intermediate AST node.
 * The composer parameter carries the previous expression for postfix parsing.
 */
export interface ParserPlugin<
    TOutput extends MaybeLocated = LocatedASTNode,
    TType = string,
>
    extends PhaseSupport<'parse',
        ParseContext,
        StringCursor,
        StringCursor,
        any,
        TOutput,
        any,
        Parser<TType>>
{
    initializeParser?(parser: Parser<TType>): void;

    /** Higher values win when multiple parser plugins match; equal precedence remains ambiguous. */
    precedence?: number;

    isPostfix?: boolean;

    /**
     * Optional human-readable explanation of why this plugin matched the
     * input at the cursor's current position. Invoked when the parser or
     * plugin registry detects that several plugins claim the same input, and
     * appended to the resulting 'Multiple plugins matched' diagnostic so the
     * conflict can be diagnosed from the error message alone.
     */
    describeMatch?(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: unknown, minPrecedence?: number): string;
}

/** A parser plugin that also owns generic AST traversal for its parsed node. */
export type ParserWalkerPlugin<
    TNode extends LocatedASTNode = LocatedASTNode,
    TType = string,
    TWalkNode extends ASTNode = Extract<TNode, ASTNode>,
> = ParserPlugin<TNode, TType>
    & NoPhaseSupport<ASTNode, any, PipelineContext<any>, TWalkNode>;

export interface PostfixPlugin<TExpression, TNative = string>
    extends ParserPlugin<Located & TExpression, TNative>
{
    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Located & TExpression, minPrecedence?: number): boolean;
    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Located & TExpression, minPrecedence?: number): PipelineRunResult<Located & TExpression>;

    getMatches?(sourcePath: string | undefined, offset: number, mode?: string): MatchingOperator<TNative, Operator<TNative, any>>[] | undefined;
}

export abstract class CachedParserPlugin<
    TCache,
    TOutput extends MaybeLocated = LocatedASTNode,
    TNative = string,
    TPrevious extends MaybeLocated = MaybeLocated
>
    implements ParserPlugin<TOutput, TNative>
{
    private cache: Map<string, TCache> = new Map();

    private static cacheKey(sourcePath: string | undefined, offset: number, mode?: string): string
    {
        return (sourcePath ?? '<anon>') + (mode !== undefined ? '#' + mode : '') + ':' + offset;
    }

    protected addToCache(sourcePath: string | undefined, offset: number, mode: string, cache: TCache)
    {
        this.cache.set(CachedParserPlugin.cacheKey(sourcePath, offset, mode), cache);
    }

    /** Matches are keyed by (file, offset): drop them when a new parse of possibly different text starts. */
    public clearCache(): void
    {
        this.cache.clear();
    }

    public getMatches(sourcePath: string | undefined, offset: number, mode: string): TCache | undefined
    {
        return this.cache.get(CachedParserPlugin.cacheKey(sourcePath, offset, mode))
    }

    abstract can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: TPrevious, minPrecedence?: number): boolean;
    abstract parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: TPrevious, minPrecedence?: number): PipelineRunResult<Located & TOutput>;

}

type DescribeMatchHook = (source: StringCursor, context: ParseContext, parser: Parser<any>, previous?: unknown, minPrecedence?: number) => string;

export function describeParsedNode(node: unknown): string
{
    if (node === undefined || node === null)
        return String(node);
    if (typeof node !== 'object')
        return typeof node;
    const candidate = node as { statementKind?: unknown, kind?: unknown, type?: unknown, name?: unknown };
    if (typeof candidate.statementKind === 'string')
        return `statement '${candidate.statementKind}'`;
    if (typeof candidate.kind === 'string')
        return `type ${typeof candidate.name === 'string' ? `'${candidate.name}'` : `(kind '${candidate.kind}')`}`;
    if (typeof candidate.type === 'string')
        return `expression '${candidate.type}'`;
    return (node as { constructor?: { name?: string } }).constructor?.name ?? 'object';
}

/**
 * Builds the diagnostic message emitted when several plugins matched the
 * same input: one line per plugin, using the plugin's own describeMatch()
 * insight when it provides one, and a generic description of the parse
 * state otherwise.
 */
export function describeMultipleMatches(
    plugins: readonly object[],
    source: StringCursor,
    context: ParseContext,
    parser: Parser<any>,
    previous?: unknown,
    minPrecedence?: number,
    heading: string = 'Multiple plugins matched',
): string
{
    const nameOf = (plugin: object): string =>
        (plugin as { constructor?: { name?: string } }).constructor?.name ?? '<unnamed plugin>';

    const describe = (plugin: object): string =>
    {
        try
        {
            return (plugin as { describeMatch?: DescribeMatchHook }).describeMatch?.(source, context, parser, previous, minPrecedence)
                ?? `matched '${source.char}' at ${source.getReadableOffset()} in mode '${String(context.currentMode)}'`
                + (previous !== undefined ? ` after ${describeParsedNode(previous)}` : '')
                + (minPrecedence !== undefined ? ` with minPrecedence ${minPrecedence}` : '');
        }
        catch (error)
        {
            return `describeMatch threw: ${error instanceof Error ? error.message : String(error)}`;
        }
    };

    return `${heading}: ${plugins.map(nameOf).join(', ')} at ${source.getReadableOffset()} next to '${source.char}' in mode '${String(context.currentMode)}'\n`
        + plugins.map(plugin => `  - ${nameOf(plugin)}: ${describe(plugin)}`).join('\n');
}
