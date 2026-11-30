import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('Set / Map keys of a type alias or a union of string literals', () =>
{
    it('are compared as text', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type Name = string;
type Pair = 'ab' | 'cd';
export function main(): i32
{
    const built: string = 'a' + 'b';
    const names = new Set<Name>();
    names.add('ab');
    puts(names.has(built) ? 'found' : 'missing');
    const pairs = new Map<Pair, number>();
    pairs.set('ab', 1);
    puts(pairs.has(built as Pair) ? 'found' : 'missing');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'found\nfound');
    });
});
