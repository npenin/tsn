/**
 * Type alias declaration plugin.
 */


import { type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';

const TypeToken = new Token('type ');

import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { TypeExpression } from '../../../parser/types.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';

export interface TypeAliasDeclaration<TType> extends Statement
{
    readonly statementKind: 'type-alias-declaration';
    readonly name: string;
    readonly type: Type<TType>;
}

export class TypeAliasDeclarationPlugin<TType> implements StatementParserPlugin<TypeAliasDeclaration<TType>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        TypeToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        return context.currentMode === 'statements' && TypeToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        source.skipWhitespace();
        const start = source.getPosition();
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
        const type = parser.readType(source, context);
        if (!type.success || !type.output)
            return type;

        source.skipWhitespace();

        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        const statement: Located & TypeAliasDeclaration<TType> = {
            statementKind: 'type-alias-declaration',
            name,
            type: type.output,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }

    // Type aliases are type-only; codegen is a no-op in the compiler emit pipeline.
}
