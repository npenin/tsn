/**
 * Type alias declaration plugin.
 */

import { ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Statement } from '../../../parser/statements/index.js';

import type { Located } from '../../../shared/extensions.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';
import { TypeToken } from '../statements/type-alias-declaration.js';
import { augmentResults } from '../../../pipeline/index.js';

// const TypeToken = new Token('type ');

export interface TypeAliasDeclaration<TType> extends Statement
{
    readonly statementKind: 'type-alias-declaration';
    readonly source: TType;
    readonly type: TType;
}

export class TypeAliasDeclarationPlugin<TType> implements StatementParserPlugin<Located & TypeAliasDeclaration<TType>, TType>
{

    initializeParser(parser: Parser<TType>): void
    {
        TypeToken.registerKeyword(parser, true);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>): boolean
    {
        return (context.currentMode === 'statements' || context.currentMode === 'exports') && TypeToken.can_parse(source, new RegExp(String.raw`\s` + parser.identifier!.source));
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        const start = source.getPosition();
        source.skipWhitespaceAndComments(context.tokens);
        if (!TypeToken.parse(source, /\s/))
        {
            return context.reportRecoverableError(`Expected 'type' keyword`, source.getPosition());
        }
        context.tokens.push({ start: start.offset, end: source.offset, type: 'keyword' });

        source.skipWhitespaceAndComments(context.tokens);

        // Parse type name
        context.enterMode('type-definition')
        const typeDef = parser.parseWithPostfix<Type<TType>>(source, context, 1);
        context.exitMode('type-definition');
        if (!typeDef.success)
            return context.reportUnrecoverableError(`Expected type name`, source.getPosition());

        source.skipWhitespaceAndComments(context.tokens);

        // Expect '='
        if (!source.read('='))
        {
            return context.reportRecoverableError(`Expected '=' after type name`, source.getPosition());
        }

        source.skipWhitespaceAndComments(context.tokens);

        // Parse type
        const typeResult = parser.parseType(source, context);
        augmentResults(context, typeResult);
        if (!typeResult.success)
            return context;
        if (!typeResult.output)
            return context.reportRecoverableError(`Expected type after '='`, source.getPosition());

        source.skipWhitespaceAndComments(context.tokens);

        parser.tryReadEndOfStatement(source)

        const statement: Located & TypeAliasDeclaration<Type<TType>> = {
            statementKind: 'type-alias-declaration',
            source: typeDef.output!,
            type: typeResult.output,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
