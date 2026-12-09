import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('Object.assign', () =>
{
    it('copies properties onto the target and returns it', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const a = { x: 1, y: 2 };
    const b = { y: 5, z: 7 };
    const c = Object.assign(a, b);
    puts(a.y.toString());
    puts(c.z.toString());
    puts(c.x.toString());
    return 0 as i32;
}`);
        assert.match(out, /^5\n7\n1\n$/);
    });
});
