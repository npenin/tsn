import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('node:process shim', () =>
{
    it('argv has the program name and exit sets the status', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { process } from 'node:process';
export function main(): i32
{
    const args = process.argv;
    if (args.length === 1) puts("one arg");
    if (args[0].length > 0) puts("named");
    process.exit(0);
    puts("not reached");
    return 1 as i32;
}
`);
        assert.strictEqual(out.trim(), 'one arg\nnamed');
    });

    it('cwd returns a non-empty path', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { process } from 'node:process';
export function main(): i32
{
    if (process.cwd().length > 0) puts("cwd");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'cwd');
    });

    it('crypto.randomUUID gives distinct names', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const a = crypto.randomUUID();
    const b = crypto.randomUUID();
    if (a !== b) puts("distinct");
    if (a.length === b.length) puts("same length");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'distinct\nsame length');
    });

    it('global process needs no import', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    if (process.argv.length === 1) puts("global");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'global');
    });
});
