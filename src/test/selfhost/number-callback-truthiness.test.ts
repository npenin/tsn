import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a number returned from a boolean callback', () =>
{
    it('is true when non-zero', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Group { operators: number[]; }
export function main(): i32
{
    const groups: Group[] = [{ operators: [1, 2, 3, 4] }, { operators: [] }];
    if (groups.some(group => group.operators.length)) puts("some"); else puts("some-wrong");
    if (groups.every(group => group.operators.length)) puts("every-wrong"); else puts("every");
    const kept = groups.filter(group => group.operators.length);
    if (kept.length === 1) puts("filter"); else puts("filter-wrong");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'some\nevery\nfilter');
    });
});
