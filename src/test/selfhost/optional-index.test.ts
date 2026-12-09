import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('optional index access', () =>
{
    it('a?.[i] reads the element, a missing value gives undefined', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function first(xs: number[] | undefined): number
{
    return xs?.[1] ?? 7;
}
export function main(): i32
{
    puts("" + first([4, 5]) + "," + first(undefined));
    return 0 as i32;
}`);
        assert.equal(out, '5,7\n');
    });
});
