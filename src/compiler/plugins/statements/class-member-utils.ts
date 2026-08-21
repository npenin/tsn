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

/**
 * Initialize class member tokens with the parser.
 */
export function initializeClassMemberTokens<TType>(parser: Parser<TType>): void
{
    PrivateToken.registerKeyword(parser);
    ProtectedToken.registerKeyword(parser);
    PublicToken.registerKeyword(parser);
    StaticToken.registerKeyword(parser);
    ReadonlyToken.registerKeyword(parser);
    GetToken.registerKeyword(parser);
    SetToken.registerKeyword(parser);
    ConstructorToken.registerKeyword(parser);
}

/**
 * Result of parsing visibility modifiers.
 */
export interface VisibilityModifiers
{
    visibility: 'public' | 'private' | 'protected';
    isStatic: boolean;
    isReadonly: boolean;
}

/**
 * Parse visibility, static, and readonly modifiers.
 * Consumes whitespace before and after each modifier.
 *
 * @param source - The source cursor
 * @returns The parsed modifiers
 */
export function parseVisibilityModifiers(source: StringCursor): VisibilityModifiers
{
    let visibility: 'public' | 'private' | 'protected' = 'public';
    let isStatic = false;
    let isReadonly = false;

    // Try to parse visibility
    if (PrivateToken.parse(source, /\s/))
    {
        visibility = 'private';
        source.skipWhitespace();
    }
    else if (ProtectedToken.parse(source, /\s/))
    {
        visibility = 'protected';
        source.skipWhitespace();
    }
    else if (PublicToken.parse(source, /\s/))
    {
        visibility = 'public';
        source.skipWhitespace();
    }

    // Try to parse static
    if (StaticToken.parse(source, /\s/))
    {
        isStatic = true;
        source.skipWhitespace();
    }

    // Try to parse readonly
    if (ReadonlyToken.parse(source, /\s/))
    {
        isReadonly = true;
        source.skipWhitespace();
    }

    return { visibility, isStatic, isReadonly };
}
