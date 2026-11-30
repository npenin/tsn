import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('for-of over a Set that may be absent', () =>
{
    it('iterates it once narrowed', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(names: Set<string> | undefined): void
{
    if (names)
        for (const name of names)
            puts(name);
}
export function main(): i32
{
    const names = new Set<string>();
    names.add('a');
    names.add('b');
    show(names);
    show(undefined);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a\nb');
    });
});
