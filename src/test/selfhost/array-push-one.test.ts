import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('push with one argument', () =>
{
    it('appends strings, numbers, booleans and objects, and returns the new length', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const xs: string[] = [];
    xs.push('a');
    xs.push('b', 'c');
    const more = ['d', 'e'];
    xs.push(...more);
    const length = xs.push('f');
    const nums: number[] = [];
    for (let i = 0; i < 20; i++)
        nums.push(i * 2);
    const flags: boolean[] = [];
    flags.push(true);
    flags.push(false);
    const objs: { n: number }[] = [];
    objs.push({ n: 7 });
    puts(xs.join(',') + ' ' + length + ' ' + nums[19] + ' ' + (flags[0] ? 'T' : 'F') + (flags[1] ? 'T' : 'F') + ' ' + objs[0]!.n);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a,b,c,d,e,f 6 38 TF 7');
    });
});
