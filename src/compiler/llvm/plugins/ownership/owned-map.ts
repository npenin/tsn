/**
 * `OwnedMap<K, V>` (`ecmascript-base/owned-map.tsn`) as the ownership checks see it: trusted code, an owned class with
 * `drop()` whose values are of a destructible class, and whose methods are known by what they do to the map.
 */
import { runtimeFile } from '../../../../shared/source-root.js';
import { typeName, type Node } from './ast.js';

/** its public methods, and whether each changes the map */
export const mapMethods: Record<string, boolean> = { size: false, has: false, get: false, getMut: true, set: true, take: true, remove: true, drop: true };

/** what only the class itself reaches */
export const mapInternals = new Set(['keys', 'values', 'find', 'removeAt', 'discard']);

/** the classes of the module being checked that are the built-in `OwnedMap` */
let builtin = new Set<string>();

export function isOwnedMap(name: unknown): name is string
{
    return typeof name === 'string' && builtin.has(name);
}

/** the `V` of a map class */
export function mapValue(node: Node): string | undefined
{
    const set = (node['methods'] as Node[]).find(method => method['name'] === 'set');
    return typeName(set?.['parameters'].find((parameter: Node) => parameter['name'] === 'value')?.declaredType);
}

/** to call before checking a module, with its class declarations */
export function findOwnedMaps(classNodes: Node[]): void
{
    const maps = classNodes.filter(node => node['monomorphicOrigin']?.template.module.path === runtimeFile('owned-map.tsn'));
    builtin = new Set(maps.map(node => node['name'] as string));
    for (const method of maps.flatMap(node => node['methods'] as Node[]))
    {
        if (!Object.hasOwn(mapMethods, method['name']))
            continue;
        // its ownership of arguments and results is followed as that of an owned method
        method['ownershipTrusted'] = true;
        // the class is not `owned`, so cannot write these return types itself
        if (method['name'] === 'get' || method['name'] === 'getMut')
            method['returnBorrow'] = { exclusive: method['name'] === 'getMut' };
    }
}
