/**
 * String literal plugin for parsing string expressions.
 * Integrates ECMAScript string support seamlessly.
 */

import { ConstantExpression } from '../expressions/constant-expression.js';
import { Token } from '../helpers/token.js';
import { BlockExpressionPlugin } from '../helpers/block-plugin.js';
import type { ParserPlugin } from '../../shared/parser-plugin.js';
import type { Located } from '../../shared/extensions.js';
import type { ParseContext, Parser, StringCursor } from '../parser.js';
import { augmentResults, type ASTNoPhaseSupport, type PipelineContext, type PipelineRunResult } from '../../pipeline/index.js';
import { stringType, type LiteralType } from '../../compiler/semantic/plugins/type-inference/_types.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { TaggedTemplateExpression } from '../expressions/tagged-template-expression.js';

const singleQuote = new Token("'");
const doubleQuote = new Token('"');
const backtick = new Token('`');

export class SingleQuotedStringPlugin extends BlockExpressionPlugin<Located & ConstantExpression<string>> implements ParserPlugin
{
    constructor()
    {
        super(singleQuote, singleQuote, { contextMode: 'expressions', readMode: 'string' }, '\\');
    }
}

export class DoubleQuotedStringPlugin extends BlockExpressionPlugin<Located & ConstantExpression<string>> implements ParserPlugin
{
    constructor()
    {
        super(doubleQuote, doubleQuote, { contextMode: 'expressions', readMode: 'string' }, '\\');
    }
}

export class BacktickStringPlugin extends BlockExpressionPlugin<Located & (ConstantExpression<string> | TaggedTemplateExpression), string, ExpressionLite> implements ParserPlugin
{
    readonly isPostfix = true;

    constructor()
    {
        super(backtick, backtick, { contextMode: 'expressions', readMode: 'templated-string' }, '\\');
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<any>, previous?: ExpressionLite)
    {
        const parsed = super.parse(source, context, parser, previous);
        if (!parsed.success || !parsed.output || !previous)
            return parsed;

        const rawStart = parsed.output.loc?.start?.offset;
        const rawEnd = parsed.output.loc?.end?.offset;
        const raw = rawStart !== undefined && rawEnd !== undefined ? source.string.slice(rawStart, rawEnd - 1) : undefined;

        const templateLoc = parsed.output.loc!;
        return context.pass(Object.assign(new TaggedTemplateExpression(previous, parsed.output, raw), {
            loc: { start: templateLoc.start, end: templateLoc.end ?? source.getPosition() }
        }));
    }

    can_walk(node: ExpressionLite): node is Located & (TaggedTemplateExpression)
    {
        return 'type' in node && (node.type === 'tagged-template');
    }

    walk(node: Located & (TaggedTemplateExpression), context: PipelineContext<any>, composer: ASTNoPhaseSupport): PipelineRunResult<TaggedTemplateExpression>
    {
        augmentResults(context, composer.walk(node.tag, context, composer));
        augmentResults(context, composer.walk(node.template, context, composer));
        return context;
    }
}

export class SingleQuotedTypeStringPlugin extends BlockExpressionPlugin<Located & LiteralType<any>> implements ParserPlugin<Located & LiteralType<any>>
{
    constructor()
    {
        super(singleQuote, singleQuote, { contextMode: 'type', readMode: 'string' }, '\\');
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<any>)
    {
        const exp = super.parse(source, context, parser);

        return context.pass({
            kind: 'literal',
            parent: stringType,
            value: (exp.output as unknown as ConstantExpression<string>).value,
            loc: exp.output!.loc
        } as Located & LiteralType<any>);
    }
}

export class DoubleQuotedTypeStringPlugin extends BlockExpressionPlugin<Located & LiteralType<any>> implements ParserPlugin<Located & LiteralType<any>>
{
    constructor()
    {
        super(doubleQuote, doubleQuote, { contextMode: 'type', readMode: 'string' }, '\\');
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<any>)
    {
        const exp = super.parse(source, context, parser);

        return context.pass({
            kind: 'literal',
            parent: stringType,
            value: (exp.output as unknown as ConstantExpression<string>).value,
            loc: exp.output!.loc
        } as Located & LiteralType<any>);
    }
}

export class BacktickTypeStringPlugin extends BlockExpressionPlugin<Located & LiteralType<any>> implements ParserPlugin<Located & LiteralType<any>>
{
    constructor()
    {
        super(backtick, backtick, { contextMode: 'type', readMode: 'templated-string' }, '\\');
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<any>)
    {
        const exp = super.parse(source, context, parser);

        return context.pass({
            kind: 'literal',
            parent: stringType,
            value: (exp.output as unknown as ConstantExpression<string>).value,
            loc: exp.output!.loc
        } as Located & LiteralType<any>);
    }
}

export class SingleQuotedTypeDefinitionStringPlugin extends BlockExpressionPlugin<Located & LiteralType<any>> implements ParserPlugin<Located & LiteralType<any>>
{
    constructor()
    {
        super(singleQuote, singleQuote, { contextMode: 'type-definition', readMode: 'string' }, '\\');
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<any>, previous?: ExpressionLite | undefined)
    {
        const exp = super.parse(source, context, parser, previous);

        return context.pass({
            kind: 'literal',
            parent: stringType,
            value: (exp.output as unknown as ConstantExpression<string>).value,
            loc: exp.output!.loc
        } as Located & LiteralType<any>);
    }
}

export class DoubleQuotedTypeDefinitionStringPlugin extends BlockExpressionPlugin<Located & LiteralType<any>> implements ParserPlugin<Located & LiteralType<any>>
{
    constructor()
    {
        super(doubleQuote, doubleQuote, { contextMode: 'type-definition', readMode: 'string' }, '\\');
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<any>, previous?: ExpressionLite | undefined)
    {
        const exp = super.parse(source, context, parser, previous);

        return context.pass({
            kind: 'literal',
            parent: stringType,
            value: (exp.output as unknown as ConstantExpression<string>).value,
            loc: exp.output!.loc
        } as Located & LiteralType<any>);
    }
}

export class BacktickTypeDefinitionStringPlugin extends BlockExpressionPlugin<Located & LiteralType<any>, any, ExpressionLite> implements ParserPlugin<Located & LiteralType<any>>
{
    constructor()
    {
        super(backtick, backtick, { contextMode: 'type-definition', readMode: 'templated-string' }, '\\');
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<any>, previous?: ExpressionLite | undefined)
    {
        const exp = super.parse(source, context, parser, previous);

        return context.pass({
            kind: 'literal',
            parent: stringType,
            value: (exp.output as unknown as ConstantExpression<string>).value,
            loc: exp.output!.loc
        } as Located & LiteralType<any>);
    }
}
