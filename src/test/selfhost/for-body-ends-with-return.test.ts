import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a for loop whose body ends with return', () =>
{
    it('compiles and returns from the loop', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function find(values: number[], wanted: number): number
{
    let found = -1;
    for (let i = 0; i < values.length; i++)
    {
        if (values[i] === wanted)
            found = i;
        return found;
    }
    return -2;
}
export function main(): i32
{
    if (find([5, 6, 7], 5) === 0) puts("first"); else puts("first-wrong");
    if (find([5, 6, 7], 7) === -1) puts("stopped"); else puts("stopped-wrong");
    if (find([], 1) === -2) puts("empty"); else puts("empty-wrong");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'first\nstopped\nempty');
    });
});
