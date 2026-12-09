import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('a number on the left of a string concatenation', () =>
{
    it('is converted when it is not a literal', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function line(): number { return 7; }
function col(n: number): string { return line() + ':' + n; }
export function main(): i32
{
    puts(col(3));
    return 0 as i32;
}`);
        assert.equal(out, '7:3\n');
    });
});
