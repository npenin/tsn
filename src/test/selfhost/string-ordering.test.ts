import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('ordering two strings', () =>
{
    it('compares them with `<`, `>`, `<=` and `>=`', () =>
    {
        const out = runProgram(`
export function main(): i32
{
    const a: string = 'ab';
    const b: string = ['a', 'c'].join('');
    console.log(a < b, a > b, a <= a, a >= b, 'b' > a, [a].join('') < 'a');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'true false true false true false');
    });
});
