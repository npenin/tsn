import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('Math (a class written in the language, an implicit import)', () =>
{
    it('rounding, extremes, abs, sqrt, constants', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    puts(Math.round(2.5).toString());
    puts(Math.round(-2.5).toString());
    puts(Math.floor(-1.5).toString());
    puts(Math.ceil(1.2).toString());
    puts(Math.max(3, 9, 4).toString());
    puts(Math.min(3, 9, 4).toString());
    puts(Math.abs(-7).toString());
    puts(Math.sqrt(16).toString());
    puts(Math.pow(2, 10).toString());
    puts(Math.PI.toString());
    return 0 as i32;
}`);
        assert.equal(out, '3\n-2\n-2\n2\n9\n3\n7\n4\n1024\n3.141592653589793\n');
    });
});
