import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('array join', () =>
{
    it('joins strings with a separator and a default comma', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const ss: string[] = ["a", "b", "c"];
    const none: string[] = [];
    puts(ss.join("-"));
    puts(ss.join());
    puts("[" + none.join("-") + "]");
    return 0 as i32;
}`);
        assert.match(out, /^a-b-c\na,b,c\n\[\]\n$/);
    });
});
