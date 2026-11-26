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

export const typeDefinitionNewArrayStartToken = new Token('[');
export const typeDefinitionNewArrayEndToken = new Token(']');
export const typeDefinitionNewObjectStartToken = new Token('{');
export const typeDefinitionNewObjectEndToken = new Token('}');
export const typeDefinitionFunctionArgStartToken = new Token('(');
export const typeDefinitionFunctionArgEndToken = new Token(')');
export const typeDefinitionColonToken = new Token(':');
export const typeDefinitionSemiColonToken = new Token(';');
export const typeDefinitionCommaToken = new Token(',');
export const typeDefinitionOptionalToken = new Token('?');


/**
 * Plugin for parsing `new` expressions (constructor calls).
 * Syntax: new ClassName(arg1, arg2, ...)
 * 
 * Leverages CallPlugin-like logic to parse arguments.
 */
export class TypeDefinitionNewObjectPlugin<NativeKind> implements ParserPlugin<Located & TypeExpression<Type<NativeKind>>, NativeKind>
{

    initializeParser(parser: Parser<NativeKind>): void
    {
        typeDefinitionNewObjectStartToken.registerKeyword(parser);
        typeDefinitionNewObjectEndToken.registerKeyword(parser);
        typeDefinitionColonToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<NativeKind>, previous?: ExpressionLite): boolean
    {
        // Only match in expression mode when we see `new` keyword and no previous expression
        if (context.currentMode !== 'type-definition') return false;
        if (previous) return false;
        const view = source.freeze();
        if (!typeDefinitionNewObjectStartToken.parse(view))
            return false;
        view.skipWhitespaceAndComments(context.tokens);
        if (!typeDefinitionNewObjectEndToken.can_parse(view))
        {
            context = context.clone();
            const identifier = parser.parseExpression(view, context)
            // context.enterMode('expressions')
            // const identifier = asExpression(parser.parse(view, context, parser), context);
            // if (!context.exitMode('expressions').success)
            //     return false;
            if (!identifier.success || !identifier.output
                || (identifier.output.type !== ExpressionType.ParameterExpression && identifier.output.type !== ExpressionType.ConstantExpression))
                return false;
        }

        typeDefinitionOptionalToken.parse(view);

        return !!typeDefinitionColonToken.parse(view);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<NativeKind>, previous?: Located & ExpressionLite): PipelineRunResult<Located & TypeExpression<Type<NativeKind>>>
    {
        const start = source.getPosition();
        // Consume the `new` keyword
        if (!typeDefinitionNewObjectStartToken.parse(source))
            return context.reportUnrecoverableError(`Expected '{' token`, source.getPosition());

        const objectMembers: MemberExpression<any, any, any>[] = [];
        source.skipWhitespaceAndComments(context.tokens);
        while (true)
        {

            context.enterMode('expressions')
            const identifier = parser.parse<ExpressionLite>(source, context, parser);
            context.exitMode('expressions')
            let optional = false;
            if (!identifier.success || !identifier.output)
                return asFailure(identifier);

            if (identifier.output.type !== ExpressionType.ParameterExpression && identifier.output.type !== ExpressionType.ConstantExpression)
                return context.reportUnrecoverableError(`Expected identifier or string literal as object key`, source.getPosition());
            source.skipWhitespaceAndComments(context.tokens);
            if (typeDefinitionOptionalToken.parse(source))
            {
                optional = true;
            }
            source.skipWhitespaceAndComments(context.tokens);
            if (!typeDefinitionColonToken.parse(source))
            {
                const isAsync = !!source.read('async');

                if (!typeDefinitionFunctionArgStartToken.can_parse(source))
                    return context.reportUnrecoverableError(`Expected ':' token`, source.getPosition());

                const signature = FunctionDeclarationPlugin.parseFunctionSignature(source, context, parser);

                if (!signature.success)
                    return asFailure(signature);

                objectMembers.push(new MemberExpression({
                    body: null as any,
                    name: identifier.output.type === ExpressionType.ParameterExpression ? (identifier.output as Located & ParameterExpression<unknown>).name : (identifier.output as Located & ConstantExpression<string>).value,
                    exported: false,
                    isAsync,
                    parameters: signature.output!.parameters,
                    returnType: signature.output!.returnType,
                    type: 'function-declaration',
                } satisfies FunctionDeclaration<NativeKind> as any, identifier.output as any, optional));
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
                ).output as any, identifier.output as any, optional));
            }

            source.skipWhitespaceAndComments(context.tokens);

            if (typeDefinitionCommaToken.parse(source) || typeDefinitionSemiColonToken.parse(source))
            {
                source.skipWhitespaceAndComments(context.tokens);
                if (typeDefinitionNewObjectEndToken.parse(source))
                    break;
            }
            else if (typeDefinitionNewObjectEndToken.parse(source))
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
