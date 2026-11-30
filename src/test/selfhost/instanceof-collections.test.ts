import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('instanceof Map / Set / RegExp on a value', () =>
{
    it('reads what the wrapper of the collection recorded', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function kind(node: unknown): string
{
    if (node instanceof Map)
        return 'map';
    if (node instanceof Set)
        return 'set';
    if (node instanceof RegExp)
        return 'regexp';
    return 'other';
}
function count(node: unknown): number
{
    let total: number = 0;
    if (node instanceof Map)
        for (const value of node.values())
            total = total + 1;
    return total;
}
export function main(): i32
{
    const map = new Map<string, number>();
    map.set('a', 2);
    map.set('b', 3);
    puts(kind(map));
    puts(kind(new Set<string>()));
    puts(kind('x'));
    puts(kind(/a+/));
    const total = count(map);
    puts(total.toString());
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'map\nset\nother\nregexp\n2');
    });
});
