/**
 * Class member parsing utilities.
 * Provides common tokens and helpers for parsing class members.
 */

import type { Parser, StringCursor } from '../../../parser/parser.js';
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

/**
 * Result of parsing visibility modifiers.
 */
export interface Modifiers
{
    visibility: 'public' | 'private' | 'protected' | undefined;
    isStatic: boolean | undefined;
    isReadonly: boolean | undefined;
    isAbstract: boolean | undefined;
    isAsync: boolean | undefined;
}

/**
 * Parse visibility, static, and readonly modifiers.
 * Consumes whitespace before and after each modifier.
 *
 * @param source - The source cursor
 * @returns The parsed modifiers
 */
export function parseModifiers(source: StringCursor, options?: { visibility?: boolean }): Modifiers
{
    let visibility: 'public' | 'private' | 'protected' | undefined = undefined;
    let isStatic: boolean | undefined = undefined;
    let isReadonly: boolean | undefined = undefined;
    let isAbstract: boolean | undefined = undefined;
    let isAsync: boolean | undefined = undefined;

    if (options?.visibility)
    {
        // Try to parse visibility
        if (PrivateToken.parse(source, /\s/))
        {
            visibility = 'private';
            source.skipWhitespaceAndComments();
        }
        else if (ProtectedToken.parse(source, /\s/))
        {
            visibility = 'protected';
            source.skipWhitespaceAndComments();
        }
        else if (PublicToken.parse(source, /\s/))
        {
            visibility = 'public';
            source.skipWhitespaceAndComments();
        }

        if (AbstractToken.parse(source, /\s/))
        {
            isAbstract = true;
            source.skipWhitespaceAndComments();
        }

        // Try to parse static
        if (StaticToken.parse(source, /\s/))
        {
            isStatic = true;
            source.skipWhitespaceAndComments();
        }
    }

    if (AsyncToken.parse(source, /\s/))
    {
        isAsync = true;
        source.skipWhitespaceAndComments();

    }

    // Try to parse readonly
    if (ReadonlyToken.parse(source, /\s/))
    {
        isReadonly = true;
        source.skipWhitespaceAndComments();
    }

    return { visibility, isStatic, isReadonly, isAbstract, isAsync };
}
