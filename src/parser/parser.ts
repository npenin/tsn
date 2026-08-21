import { PluginRegistry } from '../pipeline/plugin-registry.js';
import type { CompilationOptions } from '../compiler/types.js';
import type { ParseContext, PhaseName, PipelineContext, PipelineRunResult } from '../pipeline/types.js';
import type { Located, LocatedASTNode } from '../shared/extensions.js';
import type { ParserPlugin, PostfixPlugin } from '../shared/parser-plugin.js';
import type { ExpressionLite } from './expressions/expression.js';
import type { Program, Statement } from './statements/index.js';
import { type SourcePosition, type TypeExpression } from './types.js';
import { augmentResults } from '../pipeline/runner.js';
import { DefaultPipelineContext } from '../pipeline/context.js';
import type { ExtensionLoader } from '../shared/extension-loader.js';
import type { Type } from '../compiler/semantic/plugins/type-inference/_types.js';

export interface Cursor
{
    offset: number;
    freeze(): Cursor;
}

export type ParsedNode<TExpression extends ExpressionLite, TStatement extends Statement> = TStatement | TExpression | undefined;

type ParsedNodeLike<TExpression extends ExpressionLite, TStatement extends Statement> =
    | ParsedNode<TExpression, TStatement>
    | PipelineRunResult<ParsedNode<TExpression, TStatement>>;

function isPipelineRunResult<TExpression extends ExpressionLite, TStatement extends Statement>(
    value: ParsedNodeLike<TExpression, TStatement>
): value is PipelineRunResult<ParsedNode<TExpression, TStatement>>
{
    return !!value
        && typeof value === 'object'
        && 'success' in value
        && 'diagnostics' in value
        && 'executedPhases' in value;
}

function unwrapParsedNode<TExpression extends ExpressionLite, TStatement extends Statement>(
    statement: ParsedNodeLike<TExpression, TStatement>
): PipelineRunResult<ParsedNode<TExpression, TStatement>>
{
    if (isPipelineRunResult(statement))
    {
        return statement;
    }

    return {
        success: true,
        output: statement,
        diagnostics: [],
        executedPhases: {},
    };
}

// export function asCompilerType<TType, TExpression extends ExpressionLite, TStatement extends Statement>(statement: ParsedNodeLike<TExpression, TStatement>, context: PipelineContext<PhaseName>): PipelineRunResult<Partial<Located> & (TypeExpression<TType>)>
// {
//     const expressionResult = asExpression<TExpression, TStatement>(statement, context);
//     if (!expressionResult.success || !expressionResult.output)
//         return expressionResult as unknown as PipelineRunResult<Located & TypeExpression<TType>>;

//     if (expressionResult.output.type !== 'type-expression')
//         return context.reportUnrecoverableError(`Expression ${expressionResult.output.type} is not a type expression`);

//     return expressionResult as unknown as PipelineRunResult<Located & TypeExpression<TType>>;
// }
export function asExpression<TExpression extends ExpressionLite, TStatement extends Statement>(statement: ParsedNodeLike<TExpression, TStatement>, context: PipelineContext<PhaseName>): PipelineRunResult<Partial<Located> & TExpression>
{
    const unwrapped = unwrapParsedNode(statement);
    if (!unwrapped.success || !unwrapped.output)
        return unwrapped as unknown as PipelineRunResult<Partial<Located> & TExpression>;

    if ('statementKind' in unwrapped.output)
        return context.reportUnrecoverableError('Statement is not an expression');

    return unwrapped as PipelineRunResult<Partial<Located> & TExpression>;
}
export function asStatement<TExpression extends Partial<Located> & ExpressionLite, TStatement extends Partial<Located> & Statement>(statement: ParsedNodeLike<TExpression, TStatement>, context: PipelineContext<PhaseName>): PipelineRunResult<TStatement>
{
    const unwrapped = unwrapParsedNode(statement);
    if (!unwrapped.success || !unwrapped.output)
        return unwrapped as unknown as PipelineRunResult<TStatement>;

    if (!('statementKind' in unwrapped.output))
        return context.reportUnrecoverableError("Expression is not a statement: \n" + JSON.stringify(statement), unwrapped.output.loc);

    return unwrapped as PipelineRunResult<TStatement>;
}

export function asFailure<T = any>(result: PipelineRunResult<unknown>): PipelineRunResult<T>
{
    return result as PipelineRunResult<T>;
}

export class StringCursor implements Cursor
{
    getPosition(): SourcePosition
    {
        return { line: this.getLineNo(), column: this.getColumn(), offset: this.offset, source: this.source };
    }
    /**
     * Gets the length of the string being parsed.
     */
    get length(): number { return this.string.length };

    /**
     * Gets the current character at the cursor position.
     */
    get char(): string | undefined { return this.string[this._offset]; };

    /**
     * Gets whether the cursor has reached the end of the file.
     */
    get eof(): boolean { return this._offset >= this.string.length; };

    /**
     * Creates a new StringCursor instance.
     * @param string - The string to parse.
     */
    constructor(public readonly string: string, public readonly source?: string) { }

    /**
     * Gets the current line number based on the cursor position.
     * @returns The line number.
     */
    public getLineNo(): number
    {
        let n = 1;
        for (let i = 0; i <= this.offset; i++)
        {
            if (this.string[i] === '\n')
                n++;
        }
        return n;
    }

    public getLine(): string
    {
        const nextLine = this.string.indexOf('\n', this.offset);
        if (nextLine == -1)
            return this.string.substring(this._offset - this.getColumn());
        else
            return this.string.substring(this._offset - this.getColumn(), nextLine);
    }

    /**
     * Gets the current column position within the current line.
     * @returns The column number (0-based).
     */
    public getColumn(): number
    {
        for (let i = this.offset; i >= 0; i--)
        {
            if (this.string[i] == '\n')
                return this.offset - i;
        }
        return this.offset;
    }

    /**
     * Gets a human-readable representation of the current cursor position.
     * @returns A string in the format "line:column".
     */
    public getReadableOffset(): string
    {
        return this.getLineNo() + ':' + this.getColumn();
    }

    private _offset: number = 0;

    /**
     * Gets the current cursor offset in the string.
     */
    get offset(): number { return this._offset; };

    /**
     * Sets the cursor offset in the string.
     * @throws Error if the offset is beyond the string length.
     */
    set offset(value: number)
    {
        this._offset = value;
        if (this._offset > this.string.length)
            throw new Error('Cursor cannot go beyond the string limit');
    };

    /**
     * Creates a copy of the current cursor state.
     * @returns A new StringCursor with the same position and content.
     */
    public freeze()
    {
        const c = new StringCursor(this.string);
        c._offset = this._offset;
        return c;
    }

    /**
     * Executes a regular expression at the current cursor position.
     * @param regex - The regular expression to execute.
     * @returns The regex match result or null if no match at current position.
     */
    public exec(regex: RegExp)
    {
        if (!regex.global)
            regex = new RegExp(regex, 'g' + regex.flags);
        regex.lastIndex = this._offset;
        const result = regex.exec(this.string);
        if (result)
        {
            if (result.index != this._offset)
                return null;
            this.offset += result[0].length;
        }
        return result;
    }

    /**
     * Reads a specific string at the current cursor position.
     * @param s - The string to read.
     * @returns true if the string was found and consumed, false otherwise.
     */
    public read(s: string)
    {
        if (this.string.length < this._offset + s.length)
            return false;

        for (let i = 0; i < s.length; i++)
        {
            if (s.codePointAt(i) !== this.string.codePointAt(this._offset + i))
                return false;
        }

        this._offset += s.length;

        return true;
    }

    /**
     * Reads a specific string, skipping whitespace before and after.
     * @param s - The string to read.
     * @returns true if the string was found and consumed, false otherwise.
     */
    public trimRead(s: string)
    {
        this.skipWhitespace();

        if (this.read(s))
        {
            this.skipWhitespace();
            return true;
        }

        return false;
    }

    /**
     * Reads a specific string, skipping whitespace before the string.
     * @param s - The string to read.
     * @returns true if the string was found and consumed, false otherwise.
     */
    public trimStartRead(s: string)
    {
        this.skipWhitespace();

        return this.read(s);
    }

    /**
     * Reads a specific string, skipping whitespace after the string.
     * @param s - The string to read.
     * @returns true if the string was found and consumed, false otherwise.
     */
    public trimEndRead(s: string)
    {
        if (this.read(s))
        {
            this.skipWhitespace();
            return true;
        }

        return false;
    }

    /**
     * Skips any whitespace characters at the current cursor position.
     * @returns The skipped whitespace string or undefined if none found.
     */
    public skipWhitespace()
    {
        return this.exec(/\s+/)?.[0];
    }
}

export class Parser<TType = string> extends PluginRegistry<'parse', ParseContext, StringCursor, LocatedASTNode, LocatedASTNode, Partial<Located> & ExpressionLite, Parser<TType>>
{
    public createContext(context: PipelineContext<'parse'>, _loader: ExtensionLoader<TType>, options: CompilationOptions<TType>): ParseContext
    {
        this.plugins.forEach(plugin => (plugin as ParserPlugin<any, TType>).initializeParser?.(this));
        this.modes.push('program');
        return Object.assign(new DefaultPipelineContext('parse'), {
            currentMode: this.currentMode!,
            sourceFileName: options.source
        });

    }

    canParseKeyword(source: StringCursor)
    {
        if (!this.identifier)
            return false;

        const view = source.freeze();
        const id = this.readIdentifier(view);
        if (id && this.reservedKeywords.has(id) || !id && this.reservedKeywords.has(source.char!))
            return true;
        return false;
    }
    parseWithPostfix<T>(source: StringCursor, context: ParseContext, minPrecedence: number): PipelineRunResult<Partial<Located> & T>
    {
        // First, parse a prefix expression (atom or prefix operator)
        let result = this.parse(source, context, this);
        if (!result.success)
            return result as unknown as PipelineRunResult<Partial<Located> & T>;

        return this.parsePostFix(source, context, minPrecedence, result.output! as unknown as Partial<Located> & T);
    }

    parsePostFix<T extends Partial<Located>>(source: StringCursor, context: ParseContext, minPrecedence: number, left: T): PipelineRunResult<T>
    {
        // Then, parse infix operators with Pratt parsing
        while (!source.eof)
        {
            // Find a postfix operator that can parse here
            const postfixPlugin = this.findPostfixPlugin(source, context, minPrecedence, left);
            if (!postfixPlugin) break;

            const parsed = postfixPlugin.parse(source, context, this, left, minPrecedence);
            if (!parsed.success || !parsed.output)
                return context;

            left = parsed.output as T;
        }
        return context.pass(left);
    }
    tryReadEndOfStatement(source: StringCursor, context?: ParseContext)
    {
        const result = !!source.exec(this.endOfStatement);
        if (!result && context)
            context.reportUnrecoverableError(`Expected end of statement but found '${source.char}'`, source.getPosition());
        return result;
    }

    readType(source: StringCursor, context: ParseContext, minPrecedence: number = 0): PipelineRunResult<Partial<Located> & Type<TType>>
    {
        this.enterMode('type', context);
        try
        {
            return this.parseWithPostfix<Type<TType>>(source, context, minPrecedence);
        }
        finally
        {
            this.exitMode('type', context);
        }
    }

    public canHandle(source: StringCursor, context: ParseContext, mode?: string, previous?: Partial<Located> & (ExpressionLite)): boolean
    {
        if (mode)
        {
            this.modes.push(mode);

            context.currentMode = mode;
        }
        try
        {
            const walker = this.walker(source, context.clone(), this, previous);
            return !!walker?.success && !!walker.output;
        }
        finally
        {
            if (mode)
                this.modes.pop();

            context.currentMode = this.currentMode!;
        }
    }

    parseProgram(source: StringCursor, context: ParseContext): PipelineRunResult<Partial<Located> & Program<Statement>>
    {
        const statements: Statement[] = [];
        if (context instanceof DefaultPipelineContext && context.addDiag == DefaultPipelineContext.prototype.addDiag)
        {
            context.addDiag = function (diag)
            {
                diag.span ??= { start: source.getPosition(), end: source.getPosition() };
                return DefaultPipelineContext.prototype.addDiag.call(this, diag);
            }
        }

        while (!source.eof)
        {
            source.skipWhitespace();
            if (source.eof) break;

            const statement = this.parseStatement(source, context);
            augmentResults(context, statement);
            if (!statement.success)
                return context;
            statements.push(statement.output!);

            source.skipWhitespace();
        }

        const pgm = {
            statementKind: 'program',
            statements,
            loc: { start: { line: 0, column: 0, offset: 0 }, end: source.getPosition() }
        } as Located & Program<Partial<Located> & Statement>;

        this.options.compiledModules!.get(context.sourceFileName!)!.output = { program: pgm, exports: {} };
        return context.pass(pgm);
    }

    parseStatement(source: StringCursor, context: ParseContext): PipelineRunResult<Partial<Located> & Statement>
    {
        this.enterMode('statements', context);

        const result = this.parse(source, context, this);
        if (!result.success)
            return result as unknown as PipelineRunResult<Partial<Located> & Statement>;
        const statementResult = asStatement<Partial<Located> & (ExpressionLite), Partial<Located> & Statement>(result.output!, context);
        if (!statementResult.success || !statementResult.output)
            return statementResult// as unknown as PipelineRunResult<Located & Statement>;

        const statement = statementResult.output;

        this.exitMode('statements', context);

        return context.pass(statement);
    }

    constructor(public readonly options: Partial<CompilationOptions<TType>> = {}, public readonly identifier: RegExp | null = /[a-zA-Z_]\w*/g, public readonly endOfStatement: RegExp = /[;\n]/g)
    {
        super('parse');
        if (options?.loader)
            this.registerPlugins(options.loader.phasedRegistries.parse?.plugins as unknown as ParserPlugin<LocatedASTNode, TType>[] ?? []);
        if (this.identifier && !this.identifier.global)
            this.identifier = new RegExp(this.identifier, 'g' + this.identifier.flags);
        if (!this.endOfStatement.global)
            this.endOfStatement = new RegExp(this.endOfStatement, 'g' + this.endOfStatement.flags);
    }

    readIdentifier(source: StringCursor): string | undefined
    {
        if (!this.identifier)
            throw new Error("Parser was not configured with an identifier regex");

        const match = source.exec(this.identifier);
        return match ? match[0] : undefined;
    }

    readEndOfStatement(source: StringCursor, context: ParseContext)
    {
        return this.tryReadEndOfStatement(source, context);
    }

    public registerPlugin(plugin: ParserPlugin<Partial<Located> & (ExpressionLite | Statement), TType>): void
    {
        super.registerPlugin(plugin);
        plugin.initializeParser?.(this);
    }

    public registerPlugins(plugins: Array<ParserPlugin<Partial<Located> & (ExpressionLite | Statement), TType>>): void
    {
        for (const plugin of plugins)
        {
            this.registerPlugin(plugin);
        }
    }

    public resetPlugins(): void
    {
        this.plugins.clear()
    }

    public readonly reservedKeywords: Set<string> = new Set();


    private readonly modes: string[] = ['expressions'];

    public enterMode(mode: string, context: ParseContext): void
    {
        this.modes.push(mode);
        context.currentMode = mode;
        if (this.options.debug)
            console.log(`ENTER mode: ${mode}`);
    }

    public exitMode(expectedMode: string, context: ParseContext): PipelineRunResult<string>
    {
        const mode = this.modes.pop();

        if (!mode)
            return context.reportUnrecoverableError("No mode to exit");

        if (mode !== expectedMode)
            return context.reportUnrecoverableError(`Expected to exit mode '${expectedMode}', but exited mode '${mode}'`);

        context.currentMode = this.currentMode!;

        if (this.options.debug)
            console.log(`LEAVE mode: ${mode}`);

        return context.pass(context.output ?? context.currentMode);
    }

    public get currentMode(): string | undefined
    {
        return this.modes.at(-1);
    }

    // /** Reference to the compiler for context during parsing */
    // public compiler?: Compiler<TType, unknown>;

    /**
     * Parse an expression using Pratt parsing with operator precedence.
     * @param source - The source cursor
     * @param minPrecedence - Minimum precedence level (default 0 for top-level)
     * @returns The parsed expression
     */
    public parseExpression(source: StringCursor, context: ParseContext, minPrecedence: number = 0): PipelineRunResult<Located & ExpressionLite>
    {
        this.enterMode('expressions', context);
        const result = this.parseWithPostfix<Located & (ExpressionLite)>(source, context, minPrecedence);

        const modeResult = this.exitMode('expressions', context);
        if (!modeResult.success)
            return context;
        return result;
    }

    /**
     * Find an infix plugin that can parse at current position with sufficient precedence.
     */
    private findPostfixPlugin(source: StringCursor, context: ParseContext, minPrecedence: number, previous: Partial<Located> | undefined): PostfixPlugin<any, TType> | undefined
    {
        const postfixPlugins = this.plugins.values().filter(p => this.isPostfixPlugin(p));

        for (const plugin of postfixPlugins)
        {
            if ((plugin as PostfixPlugin<any, TType>).can_parse(source, context, this, previous, minPrecedence))
                return plugin;
        }

        return undefined;
    }

    /**
     * Check if a plugin is a postfix plugin (has precedence property).
     */
    public isPostfixPlugin(plugin: ParserPlugin<any, TType>): plugin is PostfixPlugin<any, TType>
    {
        return typeof plugin === 'object' && plugin !== null && (plugin.isPostfix ?? false);
    }

    private parser(source: StringCursor, context: ParseContext, walker: Parser<TType>, previous?: Partial<Located> & ExpressionLite)
    {
        const plugin = this.walker(source, context, walker, previous);

        // if (!plugin?.success || !plugin.output)
        // {
        //     if (plugin?.success)
        //         return context.reportUnrecoverableError(`No prefix plugins matched the source in mode '${context.currentMode}'.`, source.getPosition());
        // }

        return plugin;
    }
    public can_parse(source: StringCursor, context: ParseContext, walker: Parser<TType>, previous?: Partial<Located> & ExpressionLite): boolean
    {
        return this.parser(source, context, walker, previous)?.success ?? false;
    }

    readonly phaseRoot = 'parse';


    public parse(source: StringCursor, context: ParseContext, walker: Parser<TType>, previous?: Partial<Located> & ExpressionLite): PipelineRunResult<Partial<Located> & (Statement | ExpressionLite)>
    {
        if (context.currentMode === 'program')
            return this.parseProgram(source, context);
        const plugin = this.parser(source, context, walker ?? this, previous);

        if (!plugin?.success)
            return asFailure(augmentResults(context, plugin));

        if (!plugin.output?.parse)
            debugger;

        // const span = source.getPosition();
        const parseResult = plugin.output!.parse(source, context, walker ?? this, undefined);
        if (!parseResult.success || !parseResult.output)
            return context.reportUnrecoverableError(`Plugin ${plugin.output!.constructor.name} failed to parse`, source.getPosition());

        // const result = parseResult.output;
        // if (result && !result.loc)
        // {
        //     (result as Located).loc = { start: span, end: source.getPosition() };
        // }
        return parseResult as PipelineRunResult<LocatedASTNode>;
    }
}


// EmitPlugin moved to compiler/codegen/emit-plugin.ts