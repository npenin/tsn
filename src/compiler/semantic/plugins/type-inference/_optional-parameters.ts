/**
 * `x?: number` says what `x: number | undefined` says, and is written out that way before anything reads the declaration: the
 * value then has somewhere to say it is absent (DYNAMIC_CALL_PLAN.md, steps 4 and 5). Only `number` and `boolean` need it,
 * the other types are pointers, which can be null. Applies to parameters, class fields, interface members and object types.
 */
import { undefinedType } from './_types.js';

type Node = Record<string, any>;

/** `type` as it is stored when it may be absent, or undefined when nothing has to change */
function boxed(type: Node | undefined): Node | undefined
{
    return type && (type['name'] === 'number' || type['name'] === 'boolean') ? { kind: 'union', members: [type, undefinedType] } : undefined;
}

export function boxOptionalDeclarations(node: unknown, seen: Set<object> = new Set()): void
{
    if (typeof node !== 'object' || node === null || seen.has(node))
        return;
    seen.add(node);
    if (node instanceof Map)
    {
        for (const value of node.values())
            boxOptionalDeclarations(value, seen);
        return;
    }
    const current = node as Node;
    const parameters = current['parameters'];
    if (Array.isArray(parameters))
        for (const parameter of parameters as Node[])
            if (parameter?.['optional'] && !parameter['initializer'])
                parameter['declaredType'] = boxed(parameter['declaredType']) ?? parameter['declaredType'];

    if (current['statementKind'] === 'class-property' && current['optional'] && !current['initializer'])
        current['type'] = boxed(current['type']) ?? current['type'];

    // the members of an object type or an interface
    const properties = current['properties'];
    for (const member of properties instanceof Map ? properties.values() : Array.isArray(properties) ? properties : [])
        if ((member as Node | undefined)?.['optional'])
            (member as Node)['type'] = boxed((member as Node)['type']) ?? (member as Node)['type'];

    for (const [key, child] of Object.entries(node))
        if (key !== 'loc' && key !== 'parent')
            boxOptionalDeclarations(child, seen);
}
