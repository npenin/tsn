import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('string indexOf / lastIndexOf', () =>
{
    it('return real indexes, -1 when absent', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const s = "/x/y/z.ts";
    puts(s.indexOf("z").toString());
    puts(s.indexOf("q").toString());
    puts(s.lastIndexOf("/").toString());
    puts(s.lastIndexOf("q").toString());
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '5\n-1\n4\n-1');
    });
});
