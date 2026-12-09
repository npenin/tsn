import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('an imported function used as a value', () =>
{
    it('can be passed to map', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { esc } from './helper.js';
export function main(): i32
{
    const xs = ["a", "b"];
    puts(xs.map(esc).join("|"));
    return 0 as i32;
}`, { 'helper.ts': 'export function esc(s: string): string { return s + "!"; }\n' });
        assert.equal(out, 'a!|b!\n');
    });
});
