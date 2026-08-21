/**
 * Function Declaration Plugin
 * Parses: fn name(params) -> Type { ... }
 */


import { asExpression, asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { BlockStatement, ExpressionStatement, FunctionDeclaration, IfStatement, ParameterDeclaration } from '../../../parser/statements/index.js';
import type { TypeExpression } from '../../../parser/types.js';
import type { Located } from '../../../shared/extensions.js';
import type { BinaryExpression } from '../../../parser/expressions/binary-expression.js';
import { ExpressionType, ParameterExpression } from '../../../parser/expressions/index.js';
import { BuiltInTypes, type Type } from '../../semantic/plugins/type-inference/_types.js';
import type { AssignmentExpression } from '../../../parser/expressions/assignment-expression.js';

const token = new Token('function', ['fn'])

export class FunctionDeclarationPlugin<TType> implements StatementParserPlugin<FunctionDeclaration<TType>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        token.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        return context.currentMode === 'statements' && token.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        const start = source.getPosition();
        token.parse(source);

        source.skipWhitespace();

        // Name
        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportWarning(`Expected function name`, source.getPosition());
        }

        source.skipWhitespace();

        // Parameters
        if (!source.read('('))
        {
            return context.reportRecoverableError(`Expected '('`, source.getPosition());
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

                if (!source.read(':'))
                {
                    return context.reportRecoverableError(`Expected ':'`, source.getPosition());
                }
                source.skipWhitespace();

                const paramType = parser.readType(source, context);
                if (!paramType.success || !paramType.output)
                    return asFailure<FunctionDeclaration<TType>>(paramType);
                source.skipWhitespace();

                // Check for default value
                let defaultValue: ExpressionLite | undefined;
                if (source.read('='))
                {
                    source.skipWhitespace();
                    optional = true; // Parameters with default values are implicitly optional
                    const defaultValueResult = asExpression(parser.parseExpression(source, context), context);
                    if (!defaultValueResult.success || !defaultValueResult.output)
                        return asFailure<FunctionDeclaration<TType>>(defaultValueResult);
                    defaultValue = defaultValueResult.output;
                    source.skipWhitespace();
                }

                parameters.push({
                    name: paramName!,
                    type: 'parameter-declaration',
                    paramType: paramType.output,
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

                throw new Error(`Expected ')'`);
            }
        }

        source.skipWhitespace();

        // Optional return type
        let returnType: Type<TType> | undefined;
        if (source.read(':'))
        {
            source.skipWhitespace();

            const returnTypeResult = parser.readType(source, context);
            if (!returnTypeResult.success || !returnTypeResult.output)
                return asFailure<FunctionDeclaration<TType>>(returnTypeResult);
            returnType = returnTypeResult.output;
            source.skipWhitespace();
        }

        // Body

        const bodyResult = asStatement(parser.parseStatement(source, context), context);
        if (!bodyResult.success || !bodyResult.output)
            return asFailure<FunctionDeclaration<TType>>(bodyResult);

        let body = bodyResult.output as Located & BlockStatement;

        if (body.statementKind !== 'block')
            body = {
                statementKind: 'block',
                statements: [body],
                loc: { start: body.loc.start, end: body.loc.end }
            } as Located & BlockStatement;

        const defaultParamInit = parameters.filter(p => p.defaultValue);
        for (const param of defaultParamInit)
        {
            body.statements.unshift({
                statementKind: 'if',
                condition: {
                    type: 'binary', operator: '===',
                    left: new ParameterExpression(param.name),
                    right: new ParameterExpression(BuiltInTypes.undefined.name),
                    loc: (param.defaultValue as Located & ExpressionLite).loc,
                } as Located & BinaryExpression<ExpressionLite>,
                thenBranch: {
                    statementKind: 'expression', expression: {
                        type: ExpressionType.AssignmentExpression,
                        left: new ParameterExpression(param.name),
                        right: param.defaultValue
                    } as AssignmentExpression,
                    loc: (param.defaultValue as Located & ExpressionLite).loc
                } as Located & ExpressionStatement,
                loc: (param.defaultValue as Located & ExpressionLite).loc
            } as Located & IfStatement)
        }

        const statement: Located & FunctionDeclaration<Type<TType>> = {
            statementKind: 'function-declaration',
            name: name!,
            parameters,
            returnType: returnType,
            body: body as Located & BlockStatement,
            exported: false,
            generic: undefined,
            loc: { start, end: body.loc.end }
        };

        return context.pass(statement);
    }
}
