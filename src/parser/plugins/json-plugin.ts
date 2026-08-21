/**
 * Instantiate expression plugin.
 * Handles constructor instantiation: new ClassName(args)
 * 
 * This plugin leverages CallPlugin-like logic to parse the constructor call,
 * then wraps the result in an InstantiateExpression.
 */

import { asExpression, asFailure, asStatement, type Parser, type StringCursor } from '../parser.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { ConstantExpression } from '../expressions/constant-expression.js';
import { Token } from '../helpers/token.js';
import type { ParserPlugin } from '../../shared/parser-plugin.js';
import { NewExpression } from '../expressions/new-expression.js';
import { MemberExpression } from '../expressions/member-expression.js';
import { ExpressionType } from '../expressions/expression-type.js';
import type { ParseContext, PipelineRunResult } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';
import { ClassMethodPlugin } from '../../compiler/plugins/statements/class-method.js';
import { augmentResults } from '../../pipeline/runner.js';
import type { BlockStatement, ClassMethod, FunctionDeclaration } from '../statements/index.js';
import type { ParameterExpression } from '../expressions/parameter-expression.js';
import type { Type } from '../../compiler/semantic/plugins/type-inference/_types.js';

export const newArrayStartToken = new Token('[');
export const newArrayEndToken = new Token(']');
export const newObjectStartToken = new Token('{');
export const newObjectEndToken = new Token('}');
export const colonToken = new Token(':');
export const commaToken = new Token(',');
export const desctructuringToken = new Token('...');
export const functionArgStartToken = new Token('(');
export const functionArgEndToken = new Token(')');
export const optionalToken = new Token('?');

/**
 * Plugin for parsing `new` expressions (constructor calls).
 * Syntax: new ClassName(arg1, arg2, ...)
 * 
 * Leverages CallPlugin-like logic to parse arguments.
 */
export class NewArrayPlugin<TType = string> implements ParserPlugin<Located & NewExpression<any>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        newArrayStartToken.registerKeyword(parser);
        newArrayEndToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        // Only match in expression mode when we see `new` keyword and no previous expression
        if (context.currentMode !== 'expressions') return false;
        if (previous) return false;
        return newArrayStartToken.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite))
    {
        const start = source.getPosition();
        // Consume the `new` keyword
        if (!newArrayStartToken.parse(source))
            return context.reportUnrecoverableError(`Expected 'new' keyword`, source.getPosition());

        const arrayMembers: MemberExpression<Array<ExpressionLite>, number, ExpressionLite>[] = [];
        source.skipWhitespace();
        while (true)
        {
            if (newArrayEndToken.parse(source))
                break;

            const member = parser.parseWithPostfix(source, context, 0);
            if (!member.success || !member.output)
                return context.reportUnrecoverableError(`Expected array end`, source.getPosition());

            arrayMembers.push(new MemberExpression(member.output as any, new ConstantExpression(arrayMembers.length), false));
            source.skipWhitespace();
            if (commaToken.parse(source))
            {
                source.skipWhitespace();
                if (newArrayEndToken.parse(source))
                    break;
            }
            else if (newArrayEndToken.parse(source))
                break;
        }
        const array = new NewExpression(...arrayMembers);
        array.newType = '['
        return context.pass(Object.assign(array, { loc: { start, end: source.getPosition() } }));
    }
}

/**
 * Plugin for parsing `new` expressions (constructor calls).
 * Syntax: new ClassName(arg1, arg2, ...)
 * 
 * Leverages CallPlugin-like logic to parse arguments.
 */
export class NewObjectPlugin<TType = string> implements ParserPlugin<Located & NewExpression<any>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        newObjectStartToken.registerKeyword(parser);
        newObjectEndToken.registerKeyword(parser);
        colonToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        // Only match in expression mode when we see `new` keyword and no previous expression
        if (context.currentMode !== 'expressions') return false;
        if (previous) return false;
        const view = source.freeze();
        if (!newObjectStartToken.parse(view))
            return false;
        view.skipWhitespace();
        if (!newObjectEndToken.can_parse(view))
        {
            if (desctructuringToken.can_parse(view))
                return true;
            context = context.clone();
            const identifier = asExpression(parser.parse(view, context, parser), context);
            if (!identifier.success || !identifier.output
                || (identifier.output.type !== ExpressionType.ParameterExpression && identifier.output.type !== ExpressionType.ConstantExpression))
                return false;
        }
        return !!colonToken.parse(view);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite): PipelineRunResult<Located & NewExpression<any>>
    {
        const start = source.getPosition();
        // Consume the `new` keyword
        if (!newObjectStartToken.parse(source))
            return context.reportUnrecoverableError(`Expected 'new' keyword`, source.getPosition());

        const objectMembers: MemberExpression<any, any, any>[] = [];
        source.skipWhitespace();
        while (true)
        {
            if (desctructuringToken.parse(source))
            {
                const member = parser.parseWithPostfix(source, context, 0);
                if (!member.success || !member.output)
                    return context.reportUnrecoverableError(`Expected expression`, source.getPosition());

                objectMembers.push(new MemberExpression(member.output as any, new ConstantExpression('...'), false));
            }
            else
            {
                const identifier = asExpression(parser.parse(source, context, parser), context);
                if (!identifier.success || !identifier.output)
                    return asFailure(identifier);

                if (identifier.output.type === 'comment')
                    continue;

                if (identifier.output.type !== ExpressionType.ParameterExpression && identifier.output.type !== ExpressionType.ConstantExpression)
                    return context.reportUnrecoverableError(`Expected identifier or string literal as object key`, source.getPosition());
                source.skipWhitespace();
                let optional = false;
                if (optionalToken.parse(source))
                    optional = true;
                if (!colonToken.parse(source))
                {
                    const signature = ClassMethodPlugin.parseFunctionSignature(source, context, parser);
                    if (!signature.success)
                        return asFailure(augmentResults(context, signature));
                    // Parse body
                    const bodyResult = asStatement(parser.parseStatement(source, context), context);
                    if (!bodyResult.success || !bodyResult.output)
                        return asFailure(bodyResult);

                    const body = bodyResult.output as Located & BlockStatement;

                    objectMembers.push(new MemberExpression({
                        statementKind: 'function-declaration',
                        name: identifier.output.type === ExpressionType.ParameterExpression ? (identifier.output as Located & ParameterExpression<unknown>).name : (identifier.output as Located & ConstantExpression<string>).value,
                        parameters: signature.output!.parameters,
                        returnType: signature.output!.returnType,
                        body,
                        exported: false,
                        loc: { start, end: source.getPosition() }
                    } satisfies (Located & FunctionDeclaration<Type<TType>>) as any, identifier.output as any, optional));
                }
                else
                {
                    source.skipWhitespace();

                    objectMembers.push(new MemberExpression(parser.parseWithPostfix(source, context, 0
                        //     , (value) =>
                        // {
                        //     const expressionResult = asExpression(value, context);
                        //     if (!expressionResult.success || !expressionResult.output)
                        //         return context.reportUnrecoverableError(`Expected expression`, source.getPosition());
                        //     return expressionResult;
                        // }
                    ).output as any, identifier.output as any, optional));
                }
            }
            if (commaToken.parse(source))
            {
                source.skipWhitespace();
                if (newObjectEndToken.parse(source))
                    break;
            }
            else if (newObjectEndToken.parse(source))
                break;

        }
        const object = new NewExpression(...objectMembers);
        object.newType = '{';
        return context.pass(Object.assign(object, { loc: { start, end: source.getPosition() } }));
    }
}

