import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('&& and || yield operand values', () =>
{
    it('x && f(x) and a && b || c return operand values', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function name(id: string | undefined): string | undefined
{
    return id && id + "!";
}
function pick(same: boolean, id: string | undefined): string | undefined
{
    return same && id || undefined;
}
function fallback(a: string | undefined, b: string): string
{
    return a || b;
}
export function main(): i32
{
    puts(name("x") ?? "none");
    puts(name(undefined) ?? "none");
    puts(pick(true, "y") ?? "none");
    puts(pick(false, "y") ?? "none");
    puts(fallback(undefined, "z"));
    puts(fallback("w", "z"));
    return 0 as i32;
}`);
        assert.equal(out, 'x!\nnone\ny\nnone\nz\nw\n');
    });
});
