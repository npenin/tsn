import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('Array.isArray on an unknown value', () =>
{
    it('narrows it to an array in the true branch', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function count(value: unknown): number
{
    if (Array.isArray(value))
        return value.length;
    return 0;
}
export function main(): i32
{
    puts("" + count([1, 2, 3]) + "," + count("x"));
    return 0 as i32;
}`);
        assert.equal(out, '3,0\n');
    });
});
