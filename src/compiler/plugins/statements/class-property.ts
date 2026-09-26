/**
 * Class property member plugin.
 * Parses property declarations in class bodies (only active in 'class-members' mode).
 */

import { asExpression, asFailure, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { ClassProperty } from '../../../parser/statements/class-member-types.js';
import { parseModifiers } from './class-member-utils.js';
import type { Located } from '../../../shared/extensions.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';
import { ExpressionVisitor } from '@akala/core/expressions';

export class ClassPropertyPlugin<TNative = string> implements StatementParserPlugin<ClassProperty<Type<TNative>>, TNative>
{
    readonly pluginTypes = ['parser'] as const;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: ExpressionLite): boolean
    {
        // Only parse in class-members mode
        if (context.currentMode !== 'class-members')
        {
            return false;
        }

        // Check if we're at the start of a property by looking for identifier followed by ':'
        const view = source.freeze();

        view.skipWhitespaceAndComments();

        parseModifiers(view, { visibility: true });

        view.skipWhitespaceAndComments();

        // Try to read an identifier
        const identifier = parser.readIdentifier(view);
        if (!identifier)
        {
            return false;
        }

        view.skipWhitespaceAndComments();

        view.read('?');
        view.skipWhitespaceAndComments();

        // A property must be followed by ':' (not '(' which would be a method)
        return view.char === ':' || view.char === '=';
    }

    parse(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TNative>,
        previous?: Located & ExpressionLite
    )
    {
        source.skipWhitespaceAndComments();

        const start = source.getPosition();
        // Parse visibility, static, and readonly modifiers
        const modifiers = parseModifiers(source, { visibility: true });

        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected property name`, source.getPosition());
        }

        const optional = source.read('?');

        const property: Located & Partial<ClassProperty<Type<TNative>>> = {
            statementKind: 'class-property',
            name,
            optional,
            visibility: modifiers.visibility ?? 'public',
            static: modifiers.isStatic ?? false,
            readonly: modifiers.isReadonly ?? false,
            loc: { start, end: source.getPosition() },
        };

        source.skipWhitespaceAndComments();

        if (source.read(':'))
        {
            source.skipWhitespaceAndComments();
            const typeResult = parser.parseType(source, context);
            if (!typeResult.success || !typeResult.output)
                return typeResult;
            property.type = typeResult.output;
        }

        source.skipWhitespaceAndComments();

        if (source.read('='))
        {
            source.skipWhitespaceAndComments();
            const initializerResult = asExpression(parser.parseExpression(source, context), context);
            if (!initializerResult.success || !initializerResult.output)
                return asFailure<ClassProperty<TNative>>(initializerResult);
            property.initializer = initializerResult.output;
        }
        // Try to read end of statement (semicolon or newline), but don't require it
        parser.tryReadEndOfStatement(source);

        source.skipWhitespaceAndComments();

        return context.pass(property);
    }
}
