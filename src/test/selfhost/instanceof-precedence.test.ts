import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('instanceof beside && and ||', () =>
{
    it('binds tighter than both', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(value: unknown): void
{
    if (value instanceof Map || value instanceof Set)
        puts('collection');
    else
        puts('other');
}
export function main(): i32
{
    show(new Map<string, string>());
    show(new Set<string>());
    show('text');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'collection\ncollection\nother');
    });
});
