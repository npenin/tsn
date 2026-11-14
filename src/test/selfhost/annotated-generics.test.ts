import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('annotated generic types and `??` iterables', () =>
{
    it('keeps the type arguments of `Map<K, V>` annotations and iterates `a?.entries() ?? []`', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function total(opts?: Map<string, number>): number
{
    let n = 0;
    for (const [name, value] of opts?.entries() ?? [])
        n = n + value;
    return n;
}
export function main(): i32
{
    const m: Map<string, number> = new Map<string, number>();
    m.set("a", 4);
    m.set("b", 5);
    puts(total(m).toString());
    puts(total(undefined).toString());
    return 0 as i32;
}`);
        assert.match(out, /^9\n0\n$/);
    });
});
