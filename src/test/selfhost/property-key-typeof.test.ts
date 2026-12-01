import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a `PropertyKey` value', () =>
{
    it('is a string or a number to `typeof`', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(key: PropertyKey | undefined): void
{
    if (typeof key === 'string')
        puts(key);
    else if (typeof key === 'number')
        puts('number');
    else
        puts('nothing');
}
export function main(): i32
{
    const key: string = 'v.' + 'kind';
    show(key);
    show(3);
    show(undefined);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'v.kind\nnumber\nnothing');
    });
});
