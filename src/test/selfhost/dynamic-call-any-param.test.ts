import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('dynamic call to a callee with an `any` parameter', () =>
{
    it('still passes a boxed object, string and number as values the callee can inspect', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Thing { x: number = 1; }
class Plug
{
    kind(v: any): boolean { return typeof v === 'object' || (typeof v === 'string' && v === 'hi') || (typeof v === 'number' && v === 5); }
}
export function main(): i32
{
    const p = new Plug() as Record<string, any>;
    const key = 'kind';
    const o: any = new Thing();
    const s: any = "hi";
    const n: any = 5;
    if (p[key](o)) puts("o");
    if (p[key](s)) puts("s");
    if (p[key](n)) puts("n");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'o\ns\nn');
    });
});
