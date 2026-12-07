import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`Set<T>` is cloned per type argument', () =>
{
    it('compares by the element type and keeps it where the set is walked or built from its place', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type Z = number | null;
function made(): Set<string> { return new Set(); }
export function main(): i32
{
    const words = made();
    words.add('k' + 'ey');
    if (words.has('ke' + 'y')) puts('string');
    for (const word of words) puts(word);
    const numbers = new Set<number>();
    numbers.add(3); numbers.add(-2.5); numbers.add(3);
    for (const n of Array.from(numbers)) puts(n.toString());
    const flags = new Set<boolean>();
    flags.add(true);
    if (flags.has(true) && !flags.has(false)) puts('boolean');
    const maybe = new Set<Z>();
    maybe.add(null);
    console.log(maybe);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'string\nkey\n3\n-2.5\nboolean\nSet(1) { null }');
    });
});
