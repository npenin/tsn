/**
 * Interface declaration plugin.
 */

import { type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { TypeExpression } from '../../../parser/types.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';
import { augmentResults } from '../../../pipeline/runner.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';

const interfaceToken = new Token('interface');

export interface InterfaceDeclaration<TType> extends Statement
{
    readonly statementKind: 'interface-declaration';
    readonly name: string;
    readonly properties: PropertyDeclaration<TType>[];
    readonly methods: MethodSignature<TType>[];
}

export interface PropertyDeclaration<TType>
{
    readonly name: string;
    readonly type: Type<TType>;
    readonly optional: boolean;
    readonly readonly: boolean;
}

export interface MethodSignature<TType>
{
    readonly name: string;
    readonly parameters: { name: string; type: TypeExpression<TType> }[];
    readonly returnType: TypeExpression<TType>;
}

export class InterfaceDeclarationPlugin<TType> implements StatementParserPlugin<Located & InterfaceDeclaration<TType>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        interfaceToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return context.currentMode === 'declaration' && interfaceToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>): PipelineRunResult<Located & InterfaceDeclaration<TType>>
    {
        const start = source.getPosition();
        source.skipWhitespace();
        if (!interfaceToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'interface' keyword`, source.getPosition());
        }

        source.skipWhitespace();

        // Parse interface name

        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected interface name`, source.getPosition());
        }
        source.skipWhitespace();

        // Parse body
        if (!source.read('{'))
        {
            return context.reportRecoverableError(`Expected '{' after interface name`, source.getPosition());
        }

        const properties: PropertyDeclaration<TType>[] = [];
        const methods: MethodSignature<TType>[] = [];

        while (!source.eof && !source.read('}'))
        {
            source.skipWhitespace();

            if (source.char === '}') break;

            // Parse readonly modifier
            const readonly = source.read('readonly ');
            if (readonly) source.skipWhitespace();

            // Parse member name
            const memberName = parser.readIdentifier(source);
            if (!memberName)
            {
                return context.reportRecoverableError(`Expected member name`, source.getPosition());
            }
            source.skipWhitespace();

            // Check for optional marker
            const optional = source.read('?');
            if (optional) source.skipWhitespace();

            // Parse colon
            if (!source.read(':'))
            {
                return context.reportRecoverableError(`Expected ':' after member name`, source.getPosition());
            }

            source.skipWhitespace();

            // Parse type
            const typeResult = parser.readType(source, context);
            if (!typeResult.success || !typeResult.output)
                return augmentResults<Located & InterfaceDeclaration<TType>>(context, typeResult);

            source.skipWhitespace();

            // Check for method signature (function type)
            properties.push({
                name: memberName,
                type: typeResult.output,
                optional,
                readonly
            });

            // Expect semicolon or comma
            if (!parser.tryReadEndOfStatement(source, context))
                return context;
        }

        const statement: Located & InterfaceDeclaration<TType> = {
            statementKind: 'interface-declaration',
            name,
            properties,
            methods,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
