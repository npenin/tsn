import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('Object.create / Object.getPrototypeOf', () =>
{
    it('link an object to a prototype and read it back', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const a = { x: 1 };
    const b = Object.create(a);
    const p = Object.getPrototypeOf(b);
    puts(p === a ? "same" : "different");
    return 0 as i32;
}`);
        assert.equal(out, 'same\n');
    });
});
