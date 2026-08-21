/**
 * Class method member plugin.
 * Parses method declarations in class bodies (only active in 'class-members' mode).
 */

import { asExpression, asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { BlockStatement, ParameterDeclaration } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { ClassMethod } from '../../../parser/statements/class-member-types.js';
import { parseVisibilityModifiers } from './class-member-utils.js';
import type { Located } from '../../../shared/extensions.js';
import type { TypeExpression } from '../../../parser/types.js';
import { undefinedType, unknownType, type Type } from '../../semantic/plugins/type-inference/_types.js';

export class ClassMethodPlugin<TType = string> implements StatementParserPlugin<ClassMethod<Type<TType>>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite): boolean
    {
        // Only parse in class-members mode
        if (context.currentMode !== 'class-members')
        {
            return false;
        }

        // Check if we're at the start of a method by looking for identifier followed by '('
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

        // A method must be followed by '(' (not ':' which would be a property)
        return view.char === '(' && (!parser.reservedKeywords.has(identifier) || identifier == 'constructor');
    }

    public static parseFunctionSignature<TType>(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TType>): PipelineRunResult<{ parameters: ParameterDeclaration<Type<TType>>[], returnType?: Type<TType> | undefined }>
    {

        if (!source.read('('))
        {
            return context.reportRecoverableError(`Expected '(' after method name`, source.getPosition());
        }

        const parameters: ParameterDeclaration<Type<TType>>[] = [];
        source.skipWhitespace();

        if (!source.read(')'))
        {
            while (true)
            {
                const mutable = source.read('mut ');
                if (mutable) source.skipWhitespace();

                // Check for rest parameter marker (...)
                let rest = source.read('...');
                if (rest) source.skipWhitespace();

                const paramName = parser.readIdentifier(source);
                if (!paramName)
                {
                    return context.reportRecoverableError(`Expected parameter name`, source.getPosition());
                }

                source.skipWhitespace();

                // Check for optional parameter marker (?)
                let optional = source.read('?');
                if (optional) source.skipWhitespace();

                let paramType: PipelineRunResult<Partial<Located> & Type<TType>> | null = null;
                if (source.read(':'))
                {
                    source.skipWhitespace();

                    paramType = parser.readType(source, context);
                    if (!paramType.success || !paramType.output)
                        return asFailure(paramType);
                }
                source.skipWhitespace();

                // Check for default value
                let defaultValue: ExpressionLite | undefined;
                if (source.read('='))
                {
                    source.skipWhitespace();
                    optional = true; // Parameters with default values are implicitly optional
                    const defaultValueResult = asExpression(parser.parseExpression(source, context), context);
                    if (!defaultValueResult.success || !defaultValueResult.output)
                        return asFailure(defaultValueResult);
                    defaultValue = defaultValueResult.output;
                    source.skipWhitespace();
                }

                parameters.push({
                    name: paramName,
                    type: 'parameter-declaration',
                    paramType: paramType?.output ?? unknownType,
                    mutable,
                    optional,
                    rest,
                    defaultValue
                });

                source.skipWhitespace();
                if (source.read(','))
                {
                    source.skipWhitespace();
                    continue;
                }

                if (source.read(')'))
                {
                    break;
                }

                return context.reportRecoverableError(`Expected ')' or ',' after parameter`, source.getPosition());
            }
        }

        source.skipWhitespace();

        // Parse return type
        let returnType: Type<TType> | undefined = undefined;
        if (source.read(':'))
        {
            source.skipWhitespace();
            const returnTypeResult = parser.readType(source, context);
            if (!returnTypeResult.success || !returnTypeResult.output)
                return asFailure(returnTypeResult);
            returnType = returnTypeResult.output ?? undefinedType;
        }

        source.skipWhitespace();

        return context.pass({ parameters, returnType })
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
        // Parse visibility and static modifiers
        const modifiers = parseVisibilityModifiers(source);

        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected method name`, source.getPosition());
        }

        source.skipWhitespace();

        const signature = ClassMethodPlugin.parseFunctionSignature(source, context, parser);
        if (!signature.success)
            return signature;

        // Parse body
        const bodyResult = asStatement(parser.parseStatement(source, context), context);
        if (!bodyResult.success || !bodyResult.output)
            return asFailure<ClassMethod<TType>>(bodyResult);

        const body = bodyResult.output as Located & BlockStatement;

        const statement: Located & ClassMethod<Type<TType>> = {
            statementKind: 'function-declaration',
            name,
            parameters: signature.output!.parameters,
            returnType: signature.output!.returnType,
            body,
            visibility: modifiers.visibility,
            static: modifiers.isStatic,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
