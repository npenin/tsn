import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('ReadonlyMap / ReadonlyArray', () =>
{
    it('behave as the collection they view', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function total(pairs: ReadonlyMap<string, number>, extra: ReadonlyArray<number>): number
{
    let sum = 0;
    for (const e of pairs.entries())
        sum += e[1];
    for (const x of extra)
        sum += x;
    return sum;
}
export function main(): i32
{
    const m = new Map<string, number>();
    m.set("a", 1);
    m.set("b", 2);
    puts("" + total(m, [10, 20]));
    return 0 as i32;
}`);
        assert.equal(out, '33\n');
    });
});
