import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

// DYNAMIC_CALL_PLAN.md, "Wrong argument type": here the answer is ours, not Node's, so it cannot be a conformance case
describe('dynamic calls', () =>
{
    it('a typed function reached through any throws a TypeError for another argument type', { todo: 'segmentation fault today' }, () =>
    {
        const out = runProgram(`
export function main(): i32
{
    const o: any = { g: (s: string) => s.length };
    try { console.log(o.g(7)); }
    catch (e) { console.log(e instanceof TypeError ? "TypeError" : "other error"); }
    return 0 as i32;
}
`);
        assert.equal(out, 'TypeError\n');
    });
});
