/**
 * `a?.b.c()`: the `?.` short-circuits the whole chain, not just the member it is written on. A member or call whose receiver chain
 * contains an optional access is guarded like an optional access itself: it only runs when the receiver value is present.
 */
export function chainHasOptional(node: unknown): boolean
{
    let current = node as { type?: string; optional?: boolean; source?: unknown } | undefined;
    for (let depth = 0; current && typeof current === 'object' && depth < 16; depth++)
    {
        if (current.type !== 'member' && current.type !== 'call')
            return false;
        if (current.optional)
            return true;
        current = current.source as typeof current;
    }
    return false;
}

/** is this (non-optional) member / call guarded because an access earlier in its chain is optional? */
export function guardedByChain(expression: { optional?: boolean; source?: unknown }): boolean
{
    return !expression.optional && !(expression as { chainGuarded?: boolean }).chainGuarded && chainHasOptional(expression.source);
}
