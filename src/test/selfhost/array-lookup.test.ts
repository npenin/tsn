import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('array indexOf / includes', () =>
{
    it('finds numbers and strings', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const xs: number[] = [4, 5, 6];
    const ss: string[] = ["a", "b"];
    const a = xs.indexOf(6);
    const b = xs.includes(9);
    const c = ss.includes("b");
    const d = ss.indexOf("z");
    puts(a.toString());
    if (b) puts("bad2");
    if (c) puts("i3");
    puts(d.toString());
    return 0 as i32;
}`);
        assert.match(out, /^2\ni3\n-1\n$/);
    });
});
