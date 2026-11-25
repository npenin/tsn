import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('string concatenation with an absent operand', () =>
{
    it('reads as the text undefined', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function label(x: string | undefined): string
{
    return "x=" + x;
}
export function main(): i32
{
    puts(label("a"));
    puts(label(undefined));
    return 0 as i32;
}`);
        assert.equal(out, 'x=a\nx=undefined\n');
    });
});
