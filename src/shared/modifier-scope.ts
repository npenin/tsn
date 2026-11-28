/**
 * Which scope modifiers (`owned`, ...) enclose the code being parsed. A declaration plugin wraps the parse of its body,
 * so an extension can have syntax that only exists inside such a scope, as `await` does inside `async`.
 * Nested declarations inherit the modifiers of the enclosing ones.
 */

/** per parser (not per context: a cloned context used for look-ahead must see the same scopes) */
const scopes = new Map<object, string[]>();

export function parseInModifierScope<T>(parser: object, modifiers: object, parse: () => T): T
{
    const names = Object.keys(modifiers).filter(key => key.startsWith('is') && (modifiers as Record<string, unknown>)[key] === true).map(key => key.substring(2));
    if (!names.length)
        return parse();

    const outer = scopes.get(parser) ?? [];
    scopes.set(parser, [...outer, ...names]);
    try
    {
        return parse();
    }
    finally
    {
        if (outer.length)
            scopes.set(parser, outer);
        else
            scopes.delete(parser);
    }
}

export function isInModifierScope(parser: object, modifier: string): boolean
{
    return scopes.get(parser)?.includes(modifier) ?? false;
}
