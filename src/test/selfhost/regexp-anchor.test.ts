import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a pattern starting with ^', () =>
{
    it('is only tried at the start, unless an alternative or the m flag allows further', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    puts(/^b/.test("ab") ? "yes" : "no");
    puts(/^a|b/.test("xxb") ? "yes" : "no");
    puts(/(^a)|b/.test("xxb") ? "yes" : "no");
    puts(/(?:^a)?b/.test("xxb") ? "yes" : "no");
    puts(/^b/m.test("a\\nb") ? "yes" : "no");
    puts(/^a.c/.test("abc") ? "yes" : "no");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'no\nyes\nyes\nyes\nyes\nyes');
    });
});
