/**
 * Instantiate expression plugin.
 * Handles constructor instantiation: new ClassName(args)
 * 
 * This plugin leverages CallPlugin-like logic to parse the constructor call,
 * then wraps the result in an InstantiateExpression.
 */

import { asExpression, asFailure, ParseContext, type Parser, type StringCursor } from '../../parser.js';
import type { ExpressionLite } from '../../expressions/expression.js';
import { ConstantExpression } from '../../expressions/constant-expression.js';
import { Token } from '../../helpers/token.js';
import type { ParserPlugin } from '../../../shared/parser-plugin.js';
import { NewExpression } from '../../expressions/new-expression.js';
import { MemberExpression } from '../../expressions/member-expression.js';
import { ExpressionType } from '../../expressions/expression-type.js';
import type { PipelineRunResult } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';
import type { ObjectType, Type } from '../../../compiler/semantic/plugins/type-inference/_types.js';
import type { TypeExpression } from '../../types.js';
import { FunctionDeclarationPlugin } from '../../../compiler/plugins/statements/function-declaration.js';
import type { FunctionDeclaration } from '../../statements/index.js';
import type { ParameterExpression } from '../../expressions/index.js';

export const newArrayStartToken = new Token('[');
export const newArrayEndToken = new Token(']');
export const newObjectStartToken = new Token('{');
export const newObjectEndToken = new Token('}');
export const functionArgStartToken = new Token('(');
export const functionArgEndToken = new Token(')');
export const colonToken = new Token(':');
export const semiColonToken = new Token(';');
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

    initializeParser(parser: Parser<NativeKind>): void
    {
        newObjectStartToken.registerKeyword(parser);
        newObjectEndToken.registerKeyword(parser);
        colonToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<NativeKind>, previous?: ExpressionLite): boolean
    {
        return false;
        // Only match in expression mode when we see `new` keyword and no previous expression
        // if (context.currentMode !== 'type') return false;
        // if (previous) return false;
        // const view = source.freeze();
        // if (!newObjectStartToken.parse(view))
        //     return false;
        // view.skipWhitespaceAndComments(context.tokens);
        // if (!newObjectEndToken.can_parse(view))
        // {
        //     context = context.clone();
        //     const identifier = parser.parseExpression(view, context);


        //     // context.enterMode('expressions')
        //     // const identifier = asExpression(parser.parse(view, context, parser), context);
        //     // if (!context.exitMode('expressions').success)
        //     //     return false;
        //     if (!identifier.success || !identifier.output
        //         || (identifier.output.type !== ExpressionType.ParameterExpression && identifier.output.type !== ExpressionType.ConstantExpression))
        //         return false;

        //     view.skipWhitespaceAndComments(context.tokens);
        //     if (identifier.output.type === ExpressionType.ParameterExpression && (identifier.output as Located & ParameterExpression<any>).name === 'readonly')
        //     {
        //         if (!optionalToken.can_parse(view))
        //             if (!colonToken.can_parse(view))
        //             {
        //                 const identifier = parser.readIdentifier(view);

        //                 // context.enterMode('expressions')
        //                 // const identifier = asExpression(parser.parse(view, context, parser), context);
        //                 // if (!context.exitMode('expressions').success)
        //                 //     return false;
        //                 if (!identifier)
        //                     return false;

        //                 view.skipWhitespaceAndComments(context.tokens);

        //             }
        //     }
        // }

        // optionalToken.parse(view);
        // view.skipWhitespaceAndComments(context.tokens);

        // return !!colonToken.parse(view);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<NativeKind>, previous?: Located & ExpressionLite): PipelineRunResult<Located & TypeExpression<Type<NativeKind>>>
    {
        const start = source.getPosition();
        // Consume the `new` keyword
        if (!newObjectStartToken.parse(source))
            return context.reportUnrecoverableError(`Expected '{' token`, source.getPosition());

        const objectMembers: MemberExpression<any, any, any>[] = [];
        source.skipWhitespaceAndComments(context.tokens);
        while (true)
        {
            // context.enterMode('expressions')
            let identifier = parser.readIdentifier(source);
            // context.exitMode('expressions')
            let optional = false, readonly = false;
            // if (!identifier)
            //     return asFailure(identifier);

            // if (identifier.output.type !== ExpressionType.ParameterExpression && identifier.output.type !== ExpressionType.ConstantExpression)
            //     return context.reportUnrecoverableError(`Expected identifier or string literal as object key`, source.getPosition());

            source.skipWhitespaceAndComments(context.tokens);

            if (optionalToken.parse(source))
            {
                optional = true;
            }
            else if (identifier === 'readonly' &&
                !colonToken.can_parse(source))
            {
                readonly = true;
                const realId = parser.readIdentifier(source)!;
                identifier = realId;
                source.skipWhitespaceAndComments(context.tokens);

                if (optionalToken.parse(source))
                {
                    optional = true;
                }
            }
            source.skipWhitespaceAndComments(context.tokens);
            if (!colonToken.parse(source))
            {
                const isAsync = !!source.read('async');

                if (!functionArgStartToken.can_parse(source))
                    return context.reportUnrecoverableError(`Expected ':' token`, source.getPosition());

                const signature = FunctionDeclarationPlugin.parseFunctionSignature(source, context, parser);

                if (!signature.success)
                    return asFailure(signature);

                objectMembers.push(new MemberExpression({
                    body: null as any,
                    name: identifier!,
                    exported: false,
                    isAsync,
                    parameters: signature.output!.parameters,
                    returnType: signature.output!.returnType,
                    type: 'function-declaration',
                } satisfies FunctionDeclaration<NativeKind> as any, { type: ExpressionType.ParameterExpression, name: identifier } as ParameterExpression<any>, optional));
            }
            else
            {
                source.skipWhitespaceAndComments(context.tokens);

                objectMembers.push(new MemberExpression(parser.parseWithPostfix(source, context, 1
                    //     , (value) =>
                    // {
                    //     const expressionResult = asExpression(value, context);
                    //     if (!expressionResult.success || !expressionResult.output)
                    //         return context.reportUnrecoverableError(`Expected expression`, source.getPosition());
                    //     return expressionResult;
                    // }
                ).output as any, { type: ExpressionType.ParameterExpression, name: identifier } as ParameterExpression<any>, optional));
            }

            source.skipWhitespaceAndComments(context.tokens);

            if (commaToken.parse(source) || semiColonToken.parse(source))
            {
                source.skipWhitespaceAndComments(context.tokens);
                if (newObjectEndToken.parse(source))
                    break;
            }
            else if (newObjectEndToken.parse(source))
                break;

        }
        const object = { kind: 'object', callSignatures: [], indexSignature: undefined, properties: new Map(objectMembers.map(member => [propertyKeyName(member.member), { type: (member.source as unknown as TypeExpression<Type<NativeKind>>).internalType, optional: member.optional, readonly: false }] as const)) } as ObjectType<NativeKind>;
        // object.newType = '{';
        return context.pass({
            type: 'type-expression',
            internalType: object,
            name: source.string.substring(start.offset, source.getPosition().offset),
            loc: { start, end: source.getPosition() }
        } as Located & TypeExpression<Type<NativeKind>>);
    }
}



/** the name of a property key node (`a`, `'a'`, `a?`): its identifier or literal value rather than `[object Object]` */
function propertyKeyName(key: unknown): string
{
    const node = key as { name?: unknown; value?: unknown } | undefined;
    if (typeof node?.name === 'string')
        return node.name;
    if (typeof node?.value === 'string' || typeof node?.value === 'number')
        return String(node.value);
    return String(key);
}
