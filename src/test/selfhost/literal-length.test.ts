import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('members of a string literal', () =>
{
    it("'literal'.length in arithmetic and as an argument", () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function cut(offset: number): string
{
    return 'hello world'.slice(offset - 'world'.length);
}
export function main(): i32
{
    const rest = cut(11);
    puts(rest);
    if ('extends'.length === 7) puts("seven");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'world\nseven');
    });
});
