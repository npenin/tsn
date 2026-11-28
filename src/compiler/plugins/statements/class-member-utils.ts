/**
 * Class member parsing utilities.
 * Provides common tokens and helpers for parsing class members.
 */

import type { ParseContext, Parser, StringCursor } from '../../../parser/parser.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { Expression } from '../../../parser/expressions/expression.js';
import { Token } from '../../../parser/helpers/token.js';

/**
 * Visibility modifier keywords as tokens.
 */
export const PrivateToken = new Token('private');
export const ProtectedToken = new Token('protected');
export const PublicToken = new Token('public');
export const StaticToken = new Token('static');
export const ReadonlyToken = new Token('readonly');
export const GetToken = new Token('get');
export const SetToken = new Token('set');
export const ConstructorToken = new Token('constructor');
export const AbstractToken = new Token('abstract');
export const AsyncToken = new Token('async');
export const AwaitToken = new Token('await');

/**
 * A member name, `#private` ones included. Privacy is not enforced at run time, so `#name` is an ordinary
 * member whose name cannot be mistaken for a public one.
 */
export function readMemberName<TType>(parser: Parser<TType>, source: StringCursor): string | undefined
{
    // `[Symbol.iterator]` is the dialect's iteration protocol method
    if (source.exec(/\[\s*Symbol\.iterator\s*\]/))
        return '__iterator';
    const hash = source.read('#');
    const name = parser.readIdentifier(source);
    return name && hash ? `__private_${name}` : name;
}

/**
 * Initialize class member tokens with the parser.
 */
export function initializeClassMemberTokens<TType>(parser: Parser<TType>): void
{
    PrivateToken.registerKeyword(parser, true);
    ProtectedToken.registerKeyword(parser, true);
    PublicToken.registerKeyword(parser, true);
    StaticToken.registerKeyword(parser, true);
    ReadonlyToken.registerKeyword(parser, true);
    GetToken.registerKeyword(parser, true);
    SetToken.registerKeyword(parser, true);
    ConstructorToken.registerKeyword(parser, true);
    AbstractToken.registerKeyword(parser);
    AsyncToken.registerKeyword(parser, true);
    AwaitToken.registerKeyword(parser);
}

type ModifierKey<T extends string> = `is${T}`;

export type ExtendableModifiers<TModifiers extends string = string> = { [key in ModifierKey<TModifiers>]?: boolean | undefined }
/**
 * Result of parsing visibility modifiers.
 */
export type Modifiers<TModifiers extends string = string> = ExtendableModifiers<TModifiers> &
{
    visibility?: 'public' | 'private' | 'protected' | undefined;
    // isStatic: boolean | undefined;
    // isReadonly: boolean | undefined;
    // isAbstract: boolean | undefined;
    // isAsync: boolean | undefined;
}

/**
 * Parse visibility, static, and readonly modifiers.
 * Consumes whitespace before and after each modifier.
 *
 * @param source - The source cursor
 * @returns The parsed modifiers
 */
export function parseModifiers<TModifier extends string>(source: StringCursor, context: ParseContext, options?: { visibility?: boolean, customModifiers?: Map<TModifier, Token> | undefined }): Modifiers<TModifier>
{
    const result: Modifiers<TModifier> = {};
    // let visibility: 'public' | 'private' | 'protected' | undefined = undefined;

    let start = source.offset;

    if (options?.visibility)
    {
        // Try to parse visibility
        if (PrivateToken.parse(source, /\s/))
        {
            result.visibility = 'private';
            source.skipWhitespaceAndComments(context.tokens);
            context.tokens.push({ start: start, end: source.offset, type: 'keyword' })
            start = source.offset;
        }
        else if (ProtectedToken.parse(source, /\s/))
        {
            result.visibility = 'protected';
            source.skipWhitespaceAndComments(context.tokens);
            context.tokens.push({ start: start, end: source.offset, type: 'keyword' })
            start = source.offset;
        }
        else if (PublicToken.parse(source, /\s/))
        {
            result.visibility = 'public';
            context.tokens.push({ start: start, end: source.offset, type: 'keyword' })
            source.skipWhitespaceAndComments(context.tokens);
            start = source.offset;
        }
    }


    let progressed = true;
    while (progressed)
    {
        progressed = false;
        source.skipWhitespaceAndComments(context.tokens);
        for (const [name, token] of options?.customModifiers?.entries() ?? [])
        {
            if (token.parse(source, /\s/))
            {
                (result as ExtendableModifiers<TModifier>)[`is${name}`] = true;
                context.tokens.push({ start: start, end: source.offset, type: 'keyword' })
                progressed = true;
                start = source.offset;
                break;
            }
        }
    }

    return result;
}
