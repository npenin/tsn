import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('Array.at out of bounds', () =>
{
    it('is undefined, before the start and past the end', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const empty: string[] = [];
    const one: string[] = ['a'];
    puts(empty.at(-1) === undefined ? 'undefined' : 'read');
    puts(one.at(-2) === undefined ? 'undefined' : 'read');
    puts(one.at(1) === undefined ? 'undefined' : 'read');
    const last: string = one.at(-1)!;
    puts(last);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'undefined\nundefined\nundefined\na');
    });
});
