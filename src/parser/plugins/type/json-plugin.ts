/**
 * Instantiate expression plugin.
 * Handles constructor instantiation: new ClassName(args)
 * 
 * This plugin leverages CallPlugin-like logic to parse the constructor call,
 * then wraps the result in an InstantiateExpression.
 */

import { asExpression, asFailure, type Parser, type StringCursor } from '../../parser.js';
import type { ExpressionLite } from '../../expressions/expression.js';
import { ConstantExpression } from '../../expressions/constant-expression.js';
import { Token } from '../../helpers/token.js';
import type { ParserPlugin } from '../../../shared/parser-plugin.js';
import { NewExpression } from '../../expressions/new-expression.js';
import { MemberExpression } from '../../expressions/member-expression.js';
import { ExpressionType } from '../../expressions/expression-type.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';
import type { ObjectType, Type } from '../../../compiler/semantic/plugins/type-inference/_types.js';
import type { TypeExpression } from '../../types.js';
import { ClassMethodPlugin } from '../../../compiler/plugins/statements/class-method.js';
import type { FunctionDeclaration } from '../../statements/index.js';
import type { ParameterExpression } from '../../expressions/index.js';

export const newArrayStartToken = new Token('[');
export const newArrayEndToken = new Token(']');
export const newObjectStartToken = new Token('{');
export const newObjectEndToken = new Token('}');
export const functionArgStartToken = new Token('(');
export const functionArgEndToken = new Token(')');
export const colonToken = new Token(':');
export const commaToken = new Token(',');
export const optionalToken = new Token('?');


/**
 * Plugin for parsing `new` expressions (constructor calls).
 * Syntax: new ClassName(arg1, arg2, ...)
 * 
 * Leverages CallPlugin-like logic to parse arguments.
 */
export class TypeNewObjectPlugin<NativeKind> implements ParserPlugin<Located & TypeExpression<Type<NativeKind>>, NativeKind>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<NativeKind>): void
    {
        newObjectStartToken.registerKeyword(parser);
        newObjectEndToken.registerKeyword(parser);
        colonToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<NativeKind>, previous?: ExpressionLite): boolean
    {
        // Only match in expression mode when we see `new` keyword and no previous expression
        if (context.currentMode !== 'type') return false;
        if (previous) return false;
        const view = source.freeze();
        if (!newObjectStartToken.parse(view))
            return false;
        view.skipWhitespace();
        if (!newObjectEndToken.can_parse(view))
        {
            context = context.clone();
            const identifier = parser.parseExpression(view, context)
            // parser.enterMode('expressions', context);
            // const identifier = asExpression(parser.parse(view, context, parser), context);
            // if (!parser.exitMode('expressions', context).success)
            //     return false;
            if (!identifier.success || !identifier.output
                || (identifier.output.type !== ExpressionType.ParameterExpression && identifier.output.type !== ExpressionType.ConstantExpression))
                return false;
        }

        optionalToken.parse(view);

        return !!colonToken.parse(view);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<NativeKind>, previous?: Located & ExpressionLite): PipelineRunResult<Located & TypeExpression<Type<NativeKind>>>
    {
        const start = source.getPosition();
        // Consume the `new` keyword
        if (!newObjectStartToken.parse(source))
            return context.reportUnrecoverableError(`Expected '{' token`, source.getPosition());

        const objectMembers: MemberExpression<any, any, any>[] = [];
        source.skipWhitespace();
        while (true)
        {
            parser.enterMode('expressions', context);
            const identifier = asExpression(parser.parse(source, context, parser), context);
            parser.exitMode('expressions', context);
            let optional = false;
            if (!identifier.success || !identifier.output)
                return asFailure(identifier);

            if (identifier.output.type !== ExpressionType.ParameterExpression && identifier.output.type !== ExpressionType.ConstantExpression)
                return context.reportUnrecoverableError(`Expected identifier or string literal as object key`, source.getPosition());
            source.skipWhitespace();
            if (optionalToken.parse(source))
            {
                optional = true;
            }
            source.skipWhitespace();
            if (!colonToken.parse(source))
            {
                if (!functionArgStartToken.can_parse(source))
                    return context.reportUnrecoverableError(`Expected ':' token`, source.getPosition());

                const signature = ClassMethodPlugin.parseFunctionSignature(source, context, parser);

                if (!signature.success)
                    return asFailure(signature);

                objectMembers.push(new MemberExpression({
                    body: null as any,
                    name: identifier.output.type === ExpressionType.ParameterExpression ? (identifier.output as Located & ParameterExpression<unknown>).name : (identifier.output as Located & ConstantExpression<string>).value,
                    exported: false,
                    parameters: signature.output!.parameters,
                    returnType: signature.output!.returnType,
                    statementKind: 'function-declaration',
                } satisfies FunctionDeclaration<Type<NativeKind>> as any, identifier.output as any, optional));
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
            if (commaToken.parse(source))
            {
                source.skipWhitespace();
                if (newObjectEndToken.parse(source))
                    break;
            }
            else if (newObjectEndToken.parse(source))
                break;

        }
        const object = { kind: 'object', callSignatures: [], indexSignature: undefined, properties: new Map(objectMembers.map(member => [member.member.toString(), { type: (member.source as unknown as TypeExpression<Type<NativeKind>>).internalType, optional: member.optional, readonly: false }] as const)) } as ObjectType<NativeKind>;
        // object.newType = '{';
        return context.pass({
            type: 'type-expression',
            internalType: object,
            name: source.string.substring(start.offset, source.getPosition().offset),
            loc: { start, end: source.getPosition() }
        } as Located & TypeExpression<Type<NativeKind>>);
    }
}

