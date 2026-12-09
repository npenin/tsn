import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('string + inside array literals', () =>
{
    it('a lambda returning ["f" + i, n] (the element is inferred twice)', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const xs = ["a", "b"];
    const ys = xs.map((x, i) => ['f' + i, 1]);
    const first = ys[1]![0] as string;
    puts(first);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'f1');
    });
});
