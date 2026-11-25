import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('toString on strings and regular expressions, Array.find', () =>
{
    it('are available at run time', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const s: string = "abc";
    puts(s.toString());
    puts(/a+b/g.toString());
    const found = [3, 4, 5].find(x => x > 3);
    puts("" + found);
    return 0 as i32;
}`);
        assert.equal(out, 'abc\n/a+b/g\n4\n');
    });
});
