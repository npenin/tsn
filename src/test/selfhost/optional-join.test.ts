import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('optional chain call on an array', () =>
{
    it('joins an optional array of a generic result', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Result<T> { success: boolean; output?: T }
function make(ok: boolean): Result<string[]>
{
    return ok ? { success: true, output: ['a', 'b'] } : { success: false };
}
function key(ok: boolean): string | undefined
{
    const result = make(ok);
    if (result.success)
        return result.output?.join('');
    return undefined;
}
export function main(): i32
{
    const k = key(true);
    if (k !== undefined) puts(k);
    if (key(false) === undefined) puts("none");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'ab\nnone');
    });
});
