import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a ternary of calls that return nothing', () =>
{
    it('runs only the chosen branch', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function one(): void { puts('one'); }
function two(): void { puts('two'); }
function pick(first: boolean): void
{
    return first ? one() : two();
}
export function main(): i32
{
    pick(true);
    pick(false);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'one\ntwo');
    });
});
