/**
 * Class property member plugin.
 * Parses property declarations in class bodies (only active in 'class-members' mode).
 */

import { asExpression, asFailure, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { ClassProperty } from '../../../parser/statements/class-member-types.js';
import { parseVisibilityModifiers } from './class-member-utils.js';
import type { Located } from '../../../shared/extensions.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';

export class ClassPropertyPlugin<TType = string> implements StatementParserPlugin<ClassProperty<Type<TType>>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        // Only parse in class-members mode
        if (context.currentMode !== 'class-members')
        {
            return false;
        }

        // Check if we're at the start of a property by looking for identifier followed by ':'
        const view = source.freeze();

        view.skipWhitespace();

        parseVisibilityModifiers(view);

        view.skipWhitespace();

        // Try to read an identifier
        const identifier = parser.readIdentifier(view);
        if (!identifier)
        {
            return false;
        }

        view.skipWhitespace();

        // A property must be followed by ':' (not '(' which would be a method)
        return view.char === ':';
    }

    parse(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TType>,
        previous?: Located & ExpressionLite
    )
    {
        source.skipWhitespace();

        const start = source.getPosition();
        // Parse visibility, static, and readonly modifiers
        const modifiers = parseVisibilityModifiers(source);

        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected property name`, source.getPosition());
        }

        const property: Located & ClassProperty<Type<TType>> = {
            statementKind: 'class-property',
            name,
            visibility: modifiers.visibility,
            static: modifiers.isStatic,
            readonly: modifiers.isReadonly,
            loc: { start, end: source.getPosition() },
        };

        source.skipWhitespace();

        if (source.read(':'))
        {
            source.skipWhitespace();
            const typeResult = parser.readType(source, context);
            if (!typeResult.success || !typeResult.output)
                return typeResult;
            property.type = typeResult.output;
        }

        source.skipWhitespace();

        if (source.read('='))
        {
            source.skipWhitespace();
            const initializerResult = asExpression(parser.parseExpression(source, context), context);
            if (!initializerResult.success || !initializerResult.output)
                return asFailure<ClassProperty<TType>>(initializerResult);
            property.initializer = initializerResult.output;
        }
        // Try to read end of statement (semicolon or newline), but don't require it
        parser.tryReadEndOfStatement(source);

        source.skipWhitespace();

        return context.pass(property);
    }
}
