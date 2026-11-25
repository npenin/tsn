import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('new RegExp(regexp, flags)', () =>
{
    it('copies the pattern with the new flags', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const base = /b+/;
    const copy = new RegExp(base, 'g' + base.flags);
    puts(copy.global ? "global" : "not");
    puts(copy.test("abbc") ? "match" : "no");
    return 0 as i32;
}`);
        assert.equal(out, 'global\nmatch\n');
    });
});
