'use native';

// (no imports: a module this one needs to compile first would, through the types it names, end up compiling the modules that use this class)

export interface Cursor
{
    offset: number;
    freeze(): Cursor;
}

const stickyRegexes = new Map<string, RegExp>();

/** the sticky form of a regex: it only tries the cursor position instead of searching the rest of the source */
function stickyRegex(regex: RegExp): RegExp
{
    // (the same few regular expression objects come back all the time: look at them before building the text key)
    for (let i = 0; i < seenRegexes.length; i++)
        if (seenRegexes[i] === regex)
            return seenSticky[i]!;
    const sticky = stickyRegexByText(regex);
    if (seenRegexes.length < 32)
    {
        seenRegexes.push(regex);
        seenSticky.push(sticky);
    }
    return sticky;
}

const seenRegexes: RegExp[] = [];
const seenSticky: RegExp[] = [];

function stickyRegexByText(regex: RegExp): RegExp
{
    // keyed by text: a regex literal is a new object every time it is evaluated
    const key = `${regex.flags}/${regex.source}`;
    let sticky = stickyRegexes.get(key);
    if (!sticky)
    {
        sticky = new RegExp(regex.source, regex.flags.replace(/[gy]/g, '') + 'y');
        stickyRegexes.set(key, sticky);
    }
    return sticky;
}

/**
 * The tokens read so far, for highlighting. (Declared before its users: the natively compiled dialect does not resolve
 * `ParseContext['tokens']` written ahead of the class, and then calls `push` on it without packing the rest arguments.)
 */
export type CursorTokens = { start: number, end: number, type: string, modifiers?: string[] }[];

const defaultWhitespace = /\s+/;
const defaultSingleLineComment = /\/\/([^\n]*)/;
const defaultMultiLineComment = /\/\*([\s\S]*?)\*\//;

export class StringCursor implements Cursor
{
    getPosition(): { line: number; column: number; offset: number; source?: string | undefined }
    {
        return { line: this.getLineNo(), column: this.getColumn(), offset: this.offset, source: this.source };
    }

    public isAt(position: string)
    {
        const anchors = position.split(':');
        let file: string | undefined;
        let line: number | undefined;
        let column: number | undefined;
        let offset = 0;
        if (Number.isNaN(parseInt(anchors[0]!, 10)))
            file = anchors[offset++]!;
        if (offset < anchors.length)
            line = parseInt(anchors[offset++]!, 10);
        if (offset < anchors.length)
            column = parseInt(anchors[offset++]!, 10);

        if (file && !this.source?.endsWith(file))
            return false;
        if (line === undefined)
            return true;
        const actualLine = this.getLineNo();

        if (actualLine !== line)
            return false;

        if (column === undefined)
            return true;

        const actualColumn = this.getColumn();
        if (actualColumn !== column)
            return false;

        return true;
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

    /** offsets of the newlines, built on first use and shared with the frozen copies */
    // (created by the first cursor that needs it, before it is copied: a copy does not build one)
    private lines: { newlines?: number[] } | undefined;

    private get newlines(): number[]
    {
        if (!this.lines)
            this.lines = {};
        if (!this.lines.newlines)
        {
            const newlines: number[] = [];
            for (let i = this.string.indexOf('\n'); i >= 0; i = this.string.indexOf('\n', i + 1))
                newlines.push(i);
            this.lines.newlines = newlines;
        }
        return this.lines.newlines;
    }

    /** how many newlines are at or before the cursor */
    private newlineCount(): number
    {
        const newlines = this.newlines;
        let low = 0;
        let high = newlines.length;
        while (low < high)
        {
            const middle = (low + high) >> 1;
            if (newlines[middle]! <= this._offset)
                low = middle + 1;
            else
                high = middle;
        }
        return low;
    }

    /**
     * Gets the current line number based on the cursor position.
     * @returns The line number.
     */
    public getLineNo(): number
    {
        return 1 + this.newlineCount();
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
        const count = this.newlineCount();
        return count ? this._offset - this.newlines[count - 1]! : this._offset;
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
        const c = new StringCursor(this.string, this.source);
        c._offset = this._offset;
        // (the same syntax of comments and whitespace as the cursor it views)
        c.whitespace = this.whitespace;
        c.singleLineComment = this.singleLineComment;
        c.multiLineComment = this.multiLineComment;
        // (the same text: a frozen view does not look for the directive again)
        c._nativeDirective = this._nativeDirective;
        c._nativeDirectiveRead = this._nativeDirectiveRead;
        if (!this.lines)
            this.lines = {};
        c.lines = this.lines;
        return c;
    }

    /**
     * Executes a regular expression at the current cursor position.
     * @param regex - The regular expression to execute.
     * @returns The regex match result or null if no match at current position.
     */
    public execUntil(regex: RegExp, options?: { doNotConsumeRegex?: boolean })
    {
        return this.findRegexUntil(regex, options?.doNotConsumeRegex !== false);
    }

    /** Finds the next match without consuming it. */
    public readUntil(regex: RegExp)
    {
        return this.findRegexUntil(regex, false);
    }

    private findRegexUntil(regex: RegExp, consumeMatch: boolean)
    {
        if (!regex.global)
            regex = new RegExp(regex, 'g' + regex.flags);
        regex.lastIndex = this._offset;
        const result = regex.exec(this.string);
        if (result)
            this.offset = result.index + (consumeMatch ? result[0].length : 0);
        return result;
    }

    /**
     * Executes a regular expression at the current cursor position.
     * @param regex - The regular expression to execute.
     * @returns The regex match result or null if no match at current position.
     */
    public exec(regex: RegExp): RegExpExecArray | null
    {
        const anchored = stickyRegex(regex);
        anchored.lastIndex = this._offset;
        const result = anchored.exec(this.string);
        if (result)
            this.offset += result[0].length;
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
    public trimRead(s: string, tokens?: CursorTokens)
    {
        if (tokens)
            this.skipWhitespaceAndComments(tokens);
        else
            this.skipWhitespace();

        if (this.read(s))
        {
            if (tokens)
                this.skipWhitespaceAndComments(tokens);
            else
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
    public trimStartRead(s: string, tokens?: CursorTokens)
    {
        if (tokens)
            this.skipWhitespaceAndComments(tokens);
        else
            this.skipWhitespace();

        return this.read(s);
    }

    /**
     * Reads a specific string, skipping whitespace after the string.
     * @param s - The string to read.
     * @returns true if the string was found and consumed, false otherwise.
     */
    public trimEndRead(s: string, tokens?: CursorTokens)
    {
        if (this.read(s))
        {
            if (tokens)
                this.skipWhitespaceAndComments(tokens);
            else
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
        return this.exec(this.whitespace)?.[0];
    }

    // (shared: a cursor is copied for every token looked at, and a regular expression is not cheap to build)
    public whitespace = defaultWhitespace;
    public singleLineComment = defaultSingleLineComment;
    public multiLineComment = defaultMultiLineComment;

    public skipWhitespaceAndComments(tokens: CursorTokens): string[]
    {
        this.skipWhitespace();
        const comments: string[] = [];
        let offset = this.offset;
        while (true)
        {
            const singleLineComment = this.exec(this.singleLineComment);
            if (singleLineComment)
            {
                comments.push(singleLineComment[1]!);
                tokens.push({ start: offset, end: this.offset, type: 'comment' });
                this.skipWhitespace();
                continue;
            }
            const multiLineComment = this.exec(this.multiLineComment);
            if (multiLineComment)
            {
                comments.push(multiLineComment[1]!);
                tokens.push({ start: offset, end: this.offset, type: 'comment' });
                this.skipWhitespace();
                continue;
            }
            const directive = this.nativeDirective;
            if (directive && this.offset === directive.start)
            {
                tokens.push({ start: directive.start, end: directive.end, type: 'comment' });
                this.offset = directive.end;
                this.skipWhitespace();
                continue;
            }
            break;
        }
        return comments;
    }

    private _nativeDirective: { start: number, end: number } | null | undefined;
    // (a flag: natively a stored `null` reads back as `undefined`, and the search below is the costliest regular expression of the compiler)
    private _nativeDirectiveRead: boolean = false;
    /** where the file's `'use native';` directive is (it only marks classes; it is not code), if any */
    public get nativeDirective(): { start: number, end: number } | null
    {
        if (!this._nativeDirectiveRead)
        {
            const match = NATIVE_DIRECTIVE.exec(this.string);
            this._nativeDirective = match ? { start: match[1]!.length, end: match[0].length } : null;
            this._nativeDirectiveRead = true;
        }
        return this._nativeDirective ?? null;
    }
}

// (both quotes spelled out: the regular expressions of the natively compiled dialect have no backreferences)
export const NATIVE_DIRECTIVE = /^(\s*(?:(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)\s*)*)(?:'use native'|"use native");?/;
