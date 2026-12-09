import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('indexing a tagged any value', () =>
{
    it('reads a string character and an array element; push on any[] boxes', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function mk(): any[] { const a: any[] = []; a.push("a"); a.push("b"); return a; }
function boxed(v: any): any { return v; }
export function main(): i32
{
    const t: any = "hey";
    puts(t[1] as string);
    const xs = boxed(mk());
    puts(xs[1] as string);
    const missing = xs[5];
    if (missing === undefined) puts('undef');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'e\nb\nundef');
    });
});
