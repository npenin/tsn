import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a ?? b', () =>
{
    it('runs the right side only when the left one is absent', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function fallback(): string { puts('fallback'); return 'b'; }
function pick(value: string | undefined): string
{
    return value ?? fallback();
}
export function main(): i32
{
    puts(pick('a'));
    puts(pick(undefined));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a\nfallback\nb');
    });
});
