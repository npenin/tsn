import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('Array.prototype.flatMap', () =>
{
    it('concatenates the arrays the callback returns', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const xs: number[] = [1, 2, 3];
    const ys = xs.flatMap(x => [x, x * 10]);
    puts("" + ys.length + ":" + ys[3] + ":" + ys[5]);
    return 0 as i32;
}`);
        assert.equal(out, '6:20:30\n');
    });
});
