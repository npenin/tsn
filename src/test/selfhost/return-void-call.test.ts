import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`return` of a call that returns nothing', () =>
{
    it('makes the call and leaves the function', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function say(text: string): void { puts(text); }
function pick(first: boolean): void
{
    if (first)
        return say('one');
    say('two');
}
export function main(): i32
{
    pick(true);
    pick(false);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'one\ntwo');
    });
});
