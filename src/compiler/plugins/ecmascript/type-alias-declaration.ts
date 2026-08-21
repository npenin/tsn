/**
 * Type alias declaration plugin.
 */

import { type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { ParseContext } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';

const TypeToken = new Token('type ');

export interface TypeAliasDeclaration<TType> extends Statement
{
    readonly statementKind: 'type-alias-declaration';
    readonly name: string;
    readonly type: TType;
}

export class TypeAliasDeclarationPlugin<TType> implements StatementParserPlugin<Located & TypeAliasDeclaration<TType>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        TypeToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return context.currentMode === 'statements' && TypeToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        const start = source.getPosition();
        source.skipWhitespace();
        if (!TypeToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'type' keyword`, source.getPosition());
        }

        source.skipWhitespace();

        // Parse type name
        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected type name`, source.getPosition());
        }
        source.skipWhitespace();

        // Expect '='
        if (!source.read('='))
        {
            return context.reportRecoverableError(`Expected '=' after type name`, source.getPosition());
        }

        source.skipWhitespace();

        // Parse type
        const typeResult = parser.readType(source, context);
        if (!typeResult.success || !typeResult.output)
            return context.reportRecoverableError(`Expected type after '='`, source.getPosition());

        source.skipWhitespace();

        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        const statement: Located & TypeAliasDeclaration<Type<TType>> = {
            statementKind: 'type-alias-declaration',
            name,
            type: typeResult.output,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
