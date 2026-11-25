import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('Infinity / NaN globals', () =>
{
    it('Infinity compares above every number', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function limit(rest: boolean, n: number): number
{
    return rest ? Infinity : n;
}
export function main(): i32
{
    puts(3 <= limit(true, 2) ? "inf" : "finite");
    puts(3 <= limit(false, 2) ? "inf" : "finite");
    return 0 as i32;
}`);
        assert.equal(out, 'inf\nfinite\n');
    });
});
