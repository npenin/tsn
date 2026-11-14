import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('template literals (runtime)', () =>
{
    it('interpolates a string param and a post-incremented counter', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
let counter = 0;
function next(prefix: string): string
{
    return \`\${prefix}_\${counter++}\`;
}
export function main(): i32
{
    puts(next("a"));
    puts(next("a"));
    return 0 as i32;
}`);
        assert.equal(out.trim(), 'a_0\na_1');
    });
});
