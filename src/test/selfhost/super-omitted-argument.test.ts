import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('super.method() leaving an optional parameter out', () =>
{
    it('passes it as undefined', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Base
{
    show(first: string, second?: string, third?: string): void
    {
        puts(first);
        puts(second ?? 'no second');
        puts(third ?? 'no third');
    }
}
class Leaf extends Base
{
    show(first: string, second?: string, third?: string): void
    {
        super.show(first);
    }
}
export function main(): i32
{
    new Leaf().show('a', 'b', 'c');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a\nno second\nno third');
    });
});
