import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a slice of a string holding \\0', () =>
{
    it('keeps the characters after it', () =>
    {
        const out = runProgram(`
import { printf } from 'std:libc';
export function main(): i32
{
    const a: string = "a\\0b";
    const z: string = "\\0";
    printf("%d %d %d %d %d\\n", a.slice(0).length as i32, a.slice(1).length as i32, Array.from(a).length as i32, Array.from(z).length as i32, a.substring(2, 3).length as i32);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '3 2 3 1 1');
    });
});
