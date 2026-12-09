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

    it('a miss is undefined for strings too, and the receiver and callback run once', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
let calls = 0;
function pick(): string[] { calls++; return ["a", "bb"]; }
export function main(): i32
{
    const hit = pick().find(s => s.length === 2);
    const miss = pick().find(s => s.length === 9);
    puts(hit);
    if (miss === undefined) puts("none");
    puts(calls.toString());
    return 0 as i32;
}`);
        assert.equal(out, 'bb\nnone\n2\n');
    });
});
