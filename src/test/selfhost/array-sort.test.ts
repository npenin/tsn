import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('array sort', () =>
{
    it('sorts numbers in place with a comparator', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const xs: number[] = [3, 1, 2, 5, 4, 1];
    xs.sort((a, b) => a - b);
    puts(xs.join(","));
    const ys: number[] = [1, 3, 2];
    const zs = ys.sort((a, b) => b - a);
    puts(zs.join(","));
    puts(ys.join(","));
    const none: number[] = [];
    none.sort((a, b) => a - b);
    puts("[" + none.join(",") + "]");
    return 0 as i32;
}`);
        assert.match(out, /^1,1,2,3,4,5\n3,2,1\n3,2,1\n\[\]\n$/);
    });
});
