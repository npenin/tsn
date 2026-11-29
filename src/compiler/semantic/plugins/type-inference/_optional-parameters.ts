/**
 * `x?: number` says what `x: number | undefined` says, and is written out that way before anything reads the signature: the
 * value then has somewhere to say it is absent (DYNAMIC_CALL_PLAN.md, step 4). Only `number` and `boolean` need it, the
 * other types are pointers, which can be null.
 */
import { undefinedType } from './_types.js';

type Node = Record<string, any>;

export function boxOptionalParameters(node: unknown, seen: Set<object> = new Set()): void
{
    if (typeof node !== 'object' || node === null || seen.has(node))
        return;
    seen.add(node);
    const parameters = (node as Node)['parameters'];
    if (Array.isArray(parameters))
        for (const parameter of parameters as Node[])
        {
            const declared = parameter?.['declaredType'] as Node | undefined;
            if (parameter?.['optional'] && !parameter['initializer'] && declared && (declared['name'] === 'number' || declared['name'] === 'boolean'))
                parameter['declaredType'] = { kind: 'union', members: [declared, undefinedType] };
        }
    for (const [key, child] of Object.entries(node))
        if (key !== 'loc' && key !== 'parent')
            boxOptionalParameters(child, seen);
}
