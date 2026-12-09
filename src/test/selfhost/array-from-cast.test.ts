import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('Array.from over an expression with a cast', () =>
{
    it('does not infer the receiver twice', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface E { kind: 'enum'; members: Map<string, number>; }
interface U { kind: 'union'; members: number[]; }
type T = E | U;
function copy(items: T[], i: number): number
{
    if (items[i]?.kind == 'union')
    {
        const r = Array.from((items[i] as U).members.map(member => member + 1));
        return r.length;
    }
    return 0;
}
export function main(): i32
{
    const u: U = { kind: 'union', members: [1, 2, 3] };
    puts("" + copy([u], 0));
    return 0 as i32;
}`);
        assert.equal(out, '3\n');
    });
});
