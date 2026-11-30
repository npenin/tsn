import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a bare `return` in a function that has a result', () =>
{
    it('gives undefined', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function name(empty: boolean): string | undefined
{
    if (empty)
        return;
    return 'a';
}
export function main(): i32
{
    puts(name(true) === undefined ? 'none' : 'some');
    puts(name(false) === undefined ? 'none' : 'some');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'none\nsome');
    });
});
