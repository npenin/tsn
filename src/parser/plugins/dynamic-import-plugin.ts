import type { Type, TypeReference } from '../../compiler/semantic/plugins/type-inference/_types.js';

import type { Located } from '../../shared/extensions.js';
import type { ParserPlugin } from '../../shared/parser-plugin.js';
import { CallExpression } from '../expressions/call-expression.js';
import { ConstantExpression } from '../expressions/constant-expression.js';
import type { ExpressionLite, StrictExpressions, TypedExpression } from '../expressions/expression.js';
import { Token } from '../helpers/token.js';
import type { ParseContext, Parser, StringCursor } from '../parser.js';

const importToken = new Token('import');

export class DynamicImportPlugin<TNative> implements ParserPlugin<Located & (ExpressionLite | Type<TNative>), TNative>
{
    readonly precedence = 10;

    initializeParser(parser: Parser<TNative>): void
    {
        importToken.registerKeyword(parser, true);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: ExpressionLite): boolean
    {
        if (previous || (context.currentMode !== 'expressions' && context.currentMode !== 'type'))
            return false;

        const view = source.freeze();
        if (!importToken.parse(view))
            return false;

        view.skipWhitespaceAndComments(context.tokens);
        return view.char === '(';
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>)
    {
        const start = source.getPosition();
        if (!importToken.parse(source))
            return context.reportRecoverableError("Expected 'import' keyword", source.getPosition());

        source.skipWhitespaceAndComments(context.tokens);
        if (!source.read('('))
            return context.reportRecoverableError("Expected '(' after 'import'", source.getPosition());

        source.skipWhitespaceAndComments(context.tokens);
        const specifier = parser.parseExpression(source, context);
        if (!specifier.success || !specifier.output)
            return context;

        source.skipWhitespaceAndComments(context.tokens);
        const arguments_: StrictExpressions[] = [specifier.output as unknown as StrictExpressions];

        if (context.currentMode === 'expressions' && source.read(','))
        {
            source.skipWhitespaceAndComments(context.tokens);
            const options = parser.parseExpression(source, context);
            if (!options.success || !options.output)
                return context;
            arguments_.push(options.output as unknown as StrictExpressions);
            source.skipWhitespaceAndComments(context.tokens);
        }

        if (!source.read(')'))
            return context.reportRecoverableError("Expected ')' after dynamic import argument", source.getPosition());

        if (context.currentMode === 'type')
        {
            if (!(specifier.output instanceof ConstantExpression) || typeof specifier.output.value !== 'string')
                return context.reportRecoverableError('Expected a string literal module path in import type', specifier.output.loc);

            source.skipWhitespaceAndComments(context.tokens);
            if (!source.read('.'))
                return context.reportRecoverableError("Expected '.' and an exported type name after import type", source.getPosition());

            source.skipWhitespaceAndComments(context.tokens);
            const name = parser.readIdentifier(source);
            if (!name)
                return context.reportRecoverableError('Expected exported type name after import type', source.getPosition());

            return context.pass({
                kind: 'typeRef',
                name,
                modulePath: specifier.output.value,
                typeArgs: [],
                loc: { start, end: source.getPosition() }
            } satisfies Located & TypeReference<TNative>);
        }

        const method = new ConstantExpression('import');
        return context.pass(Object.assign(new CallExpression<any, any>(
            null as any,
            method as TypedExpression<any>,
            arguments_,
            false
        ), { loc: { start, end: source.getPosition() } }));
    }
}