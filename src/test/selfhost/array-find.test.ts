import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('array find', () =>
{
    it('returns the first match or undefined', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const xs: number[] = [4, 5, 6];
    const a = xs.find(x => x > 4);
    const b = xs.find(x => x > 9);
    puts(a.toString());
    if (b === undefined) puts("none");
    return 0 as i32;
}`);
        assert.match(out, /^5\nnone\n$/);
    });
});
