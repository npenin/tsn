/**
 * Interface declaration plugin.
 */


import { ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';


import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { TypeExpression } from '../../../parser/types.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';

const interfaceToken = new Token('interface');
const alternativeEndOfPropertyStatement = new Token(',');

export interface InterfaceDeclaration<TType> extends Statement
{
    readonly statementKind: 'interface-declaration';
    readonly name: string;
    readonly properties: PropertyDeclaration<TType>[];
    readonly methods: MethodSignature<TType>[];
}

export interface PropertyDeclaration<TType> extends ExpressionLite
{
    readonly type: 'property-declaration';
    readonly name: string;
    readonly propertyType: Type<TType>;
    readonly optional: boolean;
    readonly readonly: boolean;
}

export interface MethodSignature<TType> extends ExpressionLite   
{
    readonly type: 'method-signature';
    readonly name: string;
    readonly parameters: { name: string; type: TypeExpression<TType> }[];
    readonly returnType: TypeExpression<TType>;
}

export class StatementInterfaceDeclarationPlugin<TType> implements StatementParserPlugin<InterfaceDeclaration<TType>, TType>
{

    initializeParser(parser: Parser<TType>): void
    {
        interfaceToken.registerKeyword(parser);
        alternativeEndOfPropertyStatement.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        return context.currentMode === 'declaration' && interfaceToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        source.skipWhitespaceAndComments(context.tokens);

        const start = source.getPosition();
        if (!interfaceToken.parse(source))
            return context.reportRecoverableError(`Expected 'interface' keyword`, source.getPosition());

        source.skipWhitespaceAndComments(context.tokens);

        // Parse interface name
        const name = parser.readIdentifier(source);
        if (!name)
            return context.reportRecoverableError(`Expected interface name`, source.getPosition());

        source.skipWhitespaceAndComments(context.tokens);

        // Parse body
        if (!source.read('{'))
            return context.reportRecoverableError(`Expected '{' after interface name`, source.getPosition());

        const properties: (Located & PropertyDeclaration<TType>)[] = [];
        const methods: (Located & MethodSignature<TType>)[] = [];

        while (!source.eof && source.char !== '}')
        {
            source.skipWhitespaceAndComments(context.tokens);

            if (source.char === '}') break;
            const propsStart = source.getPosition();
            // Parse readonly modifier
            const readonly = source.read('readonly ');
            if (readonly) source.skipWhitespaceAndComments(context.tokens);

            // Parse member name
            const memberName = parser.readIdentifier(source);
            if (!memberName)
            {
                return context.reportRecoverableError(`Expected member name`, source.getPosition());
            }
            source.skipWhitespaceAndComments(context.tokens);

            // Check for optional marker
            const optional = source.read('?');
            if (optional) source.skipWhitespaceAndComments(context.tokens);

            // Parse colon
            if (!source.read(':'))
            {
                return context.reportRecoverableError(`Expected ':' after member name`, source.getPosition());
            }

            source.skipWhitespaceAndComments(context.tokens);

            // Parse type
            const type = parser.parseType(source, context);
            if (!type.success || !type.output)
                return type;

            source.skipWhitespaceAndComments(context.tokens);

            // Check for method signature (function type)
            properties.push({
                type: 'property-declaration',
                name: memberName,
                propertyType: type.output,
                optional,
                readonly,
                loc: { start: propsStart, end: source.getPosition() }
            });

            // Expect semicolon or comma
            source.exec(parser.endOfStatement) || alternativeEndOfPropertyStatement.parse(source);

            source.skipWhitespaceAndComments(context.tokens);
        }

        if (!source.read('}'))
        {
            return context.reportRecoverableError(`Expected '}' to close interface body`, source.getPosition());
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

    // Interfaces are type-only; codegen is a no-op in the compiler emit pipeline.
}
