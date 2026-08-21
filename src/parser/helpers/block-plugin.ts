import type { ParseContext } from "../../pipeline/types.js";
import type { Located } from "../../shared/extensions.js";
import type { ParserPlugin } from "../../shared/parser-plugin.js";
import { ConstantExpression } from "../expressions/constant-expression.js";
import type { ExpressionLite } from "../expressions/index.js";
import { asStatement, type Parser, type StringCursor } from "../parser.js";
import type { BlockStatement, Statement } from "../statements/index.js";
import { escapeRegex } from "./_uncategorized.js";
import type { Token } from "./token.js";

export abstract class BlockStatementPlugin<TType> implements ParserPlugin<Located & BlockStatement, TType>
{
    readonly pluginTypes = ['parser'] as const;
    constructor(private readonly startToken: Token, private readonly endToken: Token) 
    {
    }

    initializeParser(parser: Parser<TType>): void
    {
        this.startToken.registerKeyword(parser);
        this.endToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return context.currentMode === 'statements' && this.startToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        if (!this.startToken.parse(source))
            return context.reportUnrecoverableError(`Expected '${this.startToken.value}'`, source.getPosition());

        const block: (Partial<Located> & Statement)[] = [];
        while (!source.eof && !this.endToken.parse(source))
        {
            const statementResult = asStatement(parser.parseStatement(source, context), context);
            if (!statementResult.success || !statementResult.output)
                return statementResult;
            block.push(statementResult.output);
        }

        const statement: Located & (BlockStatement) = { statements: block, statementKind: 'block', loc: { start: block[0]!.loc!.start, end: block[block.length - 1]!.loc!.end } };
        return context.pass(statement);
    }
}

export abstract class BlockExpressionPlugin<T extends ExpressionLite = Located & ExpressionLite, TType = string> implements ParserPlugin<Located & T, TType>
{
    readonly pluginTypes = ['parser'] as const;
    private readonly escapeChar?: string | undefined;

    constructor(protected readonly startToken: Token, protected readonly endToken: Token, private readonly mode: { contextMode: string, readMode: 'string' | 'expressions' }, escapeChar?: string) 
    {
        if (escapeChar !== undefined)
            this.escapeChar = escapeRegex(escapeChar);
    }

    initializeParser(parser: Parser<TType>): void
    {
        this.startToken.registerKeyword(parser);
        this.endToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite | undefined): boolean
    {
        return context.currentMode === this.mode.contextMode && this.startToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite | undefined): ReturnType<ParserPlugin<Located & T, TType>['parse']>
    {
        if (!this.startToken.parse(source))
            return context.reportUnrecoverableError(`Expected '${this.startToken.value}'`, source.getPosition());

        let result: Located & (T);
        if (this.mode.readMode == 'string')
        {
            const start = source.getPosition();
            const contents = source.exec(new RegExp(`((?:[^${this.escapeChar}${escapeRegex(this.endToken.value)}]|(?:${this.escapeChar}.))*)${escapeRegex(this.endToken.value)}`, 'gm'));
            if (contents === null)
                return context.reportUnrecoverableError(`Expected '${this.endToken.value}'`, source.getPosition());

            result = Object.assign(new ConstantExpression(contents[1]) as unknown as T, { loc: { start, end: source.getPosition() } });
        }
        else
        {
            const parsed = parser.parseWithPostfix(source, context, 0);
            if (!parsed.success || !parsed.output)
                return parsed as unknown as ReturnType<ParserPlugin<Located & T, TType>['parse']>;

            result = parsed.output as Located & (T);

            if (!this.endToken.parse(source))
                return context.reportUnrecoverableError(`Expected '${this.endToken.value}'`, source.getPosition());

        }

        return context.pass(result);
    }
}

