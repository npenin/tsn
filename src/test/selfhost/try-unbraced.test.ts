import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('try as the unbraced body of an if', () =>
{
    it('emits the catch body once', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function g(n: number): string
{
    if (n > 0)
        try
        {
            if (n > 5) throw new Error('big');
            return 'ok';
        }
        catch (e)
        {
            puts('caught');
            return 'bad';
        }
    return 'zero';
}
export function main(): i32
{
    puts(g(1));
    puts(g(9));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'ok\ncaught\nbad');
    });
});
