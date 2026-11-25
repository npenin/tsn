import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('string + a union of primitives', () =>
{
    it('converts each member', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(value: string | number | boolean): string
{
    return 'v=' + value;
}
export function main(): i32
{
    puts(show("a"));
    puts(show(5));
    puts(show(true));
    return 0 as i32;
}`);
        assert.equal(out, 'v=a\nv=5\nv=true\n');
    });
});
