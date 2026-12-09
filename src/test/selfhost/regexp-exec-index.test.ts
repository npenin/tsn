import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('RegExp.exec result index', () =>
{
    it('reads the offset of the match', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function where(text: string): number
{
    const re = /b+/g;
    const result = re.exec(text);
    if (result)
        return result.index;
    return -1;
}
export function main(): i32
{
    puts("" + where("aabbc"));
    return 0 as i32;
}`);
        assert.equal(out, '2\n');
    });
});
