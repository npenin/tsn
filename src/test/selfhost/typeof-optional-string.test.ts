import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('typeof an optional string or function', () =>
{
    it("is 'undefined' when it is missing", () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function text(value: string | undefined): void
{
    puts(typeof value);
    if (typeof value === 'string' && value.includes('.'))
        puts('dotted');
}
function hook(run?: () => void): void
{
    puts(typeof run);
}
export function main(): i32
{
    text('a.b');
    text(undefined);
    hook(() => puts('x'));
    hook();
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'string\ndotted\nundefined\nfunction\nundefined');
    });
});
