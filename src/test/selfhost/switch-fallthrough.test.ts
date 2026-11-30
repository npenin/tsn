import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a `case` without `break`', () =>
{
    it('falls through to the next case or the default', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function pick(kind: string): string
{
    switch (kind)
    {
        case 'a':
        case 'b':
        case 'c':
            return 'letters';
        case 'd':
        default:
            return 'other';
    }
}
function count(n: i32): void
{
    switch (n)
    {
        case 1:
            puts('one');
        case 2:
            puts('two');
            break;
        case 3:
            puts('three');
    }
}
export function main(): i32
{
    puts(pick('a'));
    puts(pick('b'));
    puts(pick('c'));
    puts(pick('d'));
    puts(pick('z'));
    count(1 as i32);
    count(2 as i32);
    count(3 as i32);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'letters\nletters\nletters\nother\nother\none\ntwo\ntwo\nthree');
    });
});
