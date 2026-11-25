import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('switch on a boxed value', () =>
{
    it('compares an unknown subject case by case', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function name(v: unknown): string
{
    switch (v)
    {
        case "a": return "is a";
        case 5: return "is five";
        default: return "other";
    }
}
export function main(): i32
{
    puts(name("a"));
    puts(name(5));
    puts(name(true));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'is a\nis five\nother');
    });
});
