import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('appending to a long string', () =>
{
    it('keeps every earlier string as it was, and is not quadratic', () =>
    {
        const out = runProgram(`
import { printf, puts } from 'std:libc';
export function main(): i32
{
    let text = 'x'.repeat(300);
    const early = text;
    text += 'A';
    const withA = text;
    text += 'B';
    const forked = withA + 'C';
    const other = withA + 'D';
    text += 'E';
    let big = '';
    for (let i = 0; i < 20000; i++)
        big += 'line ' + i + '\\n';
    printf('%d %d %d %d %d %d\\n', early.length as i32, withA.length as i32, text.length as i32, forked.length as i32, other.length as i32, big.length as i32);
    puts(text.slice(299));
    puts(forked.slice(300));
    puts(other.slice(300));
    puts(withA.slice(299));
    puts(big.slice(0, 7));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '300 301 303 302 302 208890\nxABE\nAC\nAD\nxA\nline 0');
    });
});
