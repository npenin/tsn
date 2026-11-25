import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('Object.getOwnPropertyNames', () =>
{
    it('lists the own keys', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const names = Object.getOwnPropertyNames({ a: 1, b: 2 });
    puts("" + names.length + names[0] + names[1]);
    return 0 as i32;
}`);
        assert.equal(out, '2ab\n');
    });
});
