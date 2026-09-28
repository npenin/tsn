import type { ParseContext } from "../../pipeline/types.js";
import type { Located } from "../../shared/extensions.js";
import type { ParserPlugin } from "../../shared/parser-plugin.js";
import { BinaryExpression } from "../expressions/binary-expression.js";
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
        parser.registerDelimiterPair(this.startToken.value, this.endToken.value);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return context.currentMode === 'statements' && this.startToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        if (!this.startToken.parse(source))
            return context.reportUnrecoverableError(`Expected '${this.startToken.value}'`, source.getPosition());

        const start = source.getPosition();
        source.skipWhitespaceAndComments();

        const block: (Partial<Located> & Statement)[] = [];
        while (!source.eof && !this.endToken.parse(source))
        {
            source.skipWhitespaceAndComments();
            const statementResult = asStatement(parser.parseStatement(source, context, 1), context);
            if (!statementResult.success || !statementResult.output)
                return statementResult;
            block.push(statementResult.output);
            parser.tryReadEndOfStatement(source);
            source.skipWhitespaceAndComments();
        }

        const statement: Located & (BlockStatement) = { statements: block, statementKind: 'block', loc: { start: start, end: source.getPosition() } };
        return context.pass(statement);
    }
}

export abstract class BlockExpressionPlugin<T extends object = Located & ExpressionLite, TType = string> implements ParserPlugin<Located & T, TType>
{
    readonly pluginTypes = ['parser'] as const;
    private readonly escapeChar?: string | undefined;
    private readonly rawEscapeChar?: string | undefined;

    constructor(protected readonly startToken: Token, protected readonly endToken: Token, private readonly mode: { contextMode: string, readMode: 'string' | 'templated-string' | 'expressions' }, escapeChar?: string) 
    {
        if (escapeChar !== undefined)
        {
            this.escapeChar = escapeRegex(escapeChar);
            this.rawEscapeChar = escapeChar;
        }
    }

    initializeParser(parser: Parser<TType>): void
    {
        this.startToken.registerKeyword(parser);
        this.endToken.registerKeyword(parser);
        parser.registerDelimiterPair(this.startToken.value, this.endToken.value);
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
        switch (this.mode.readMode)
        {
            case 'string':
                {
                    const start = source.getPosition();
                    const contents = source.exec(new RegExp(`((?:[^${this.escapeChar ?? ''}${escapeRegex(this.endToken.value)}]|(?:${this.escapeChar ?? ''}.))*)${escapeRegex(this.endToken.value)}`, 'gm'));
                    if (contents === null)
                        return context.reportUnrecoverableError(`Expected '${this.endToken.value}'`, source.getPosition());

                    result = Object.assign(new ConstantExpression(contents[1]) as unknown as T, { loc: { start, end: source.getPosition() } });
                    break;
                }
            case 'templated-string':
                {
                    const start = source.getPosition();
                    const expressions: ExpressionLite[] = [];
                    let literal = '';
                    while (!source.eof && !this.endToken.can_parse(source))
                    {
                        if (this.rawEscapeChar && source.read(this.rawEscapeChar))
                        {
                            if (source.eof)
                                return context.reportUnrecoverableError(`Expected '${this.endToken.value}'`, source.getPosition());
                            literal += this.rawEscapeChar + source.char;
                            source.offset++;
                            continue;
                        }

                        if (source.read('${'))
                        {
                            if (literal)
                            {
                                expressions.push(new ConstantExpression(literal));
                                literal = '';
                            }

                            const parsed = parser.parseExpression(source, context);
                            if (!parsed.success || !parsed.output)
                                return parsed as unknown as ReturnType<ParserPlugin<Located & T, TType>['parse']>;

                            expressions.push(parsed.output);
                            if (!source.read('}'))
                                return context.reportUnrecoverableError("Expected '}'", source.getPosition());
                            continue;
                        }

                        literal += source.char;
                        source.offset++;
                    }

                    if (!this.endToken.parse(source))
                        return context.reportUnrecoverableError(`Expected '${this.endToken.value}'`, source.getPosition());
                    if (literal || expressions.length === 0)
                        expressions.push(new ConstantExpression(literal));

                    let expression = expressions[0]!;
                    for (const part of expressions.slice(1))
                        expression = new BinaryExpression(expression, '+', part);

                    result = Object.assign(expression as unknown as T, { loc: { start, end: source.getPosition() } });
                    break;
                }
            case 'expressions':
                {
                    source.skipWhitespaceAndComments();
                    const parsed = parser.parseWithPostfix(source, context, 1);
                    if (!parsed.success || !parsed.output)
                        return parsed as unknown as ReturnType<ParserPlugin<Located & T, TType>['parse']>;

                    result = parsed.output as Located & (T);

                    if (!this.endToken.parse(source))
                        return context.reportUnrecoverableError(`Expected '${this.endToken.value}'`, source.getPosition());
                    break;
                }
        }

        return context.pass(result);
    }
}

