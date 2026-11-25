import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('switch on a string-literal alias', () =>
{
    it('compares by content', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type Kind = 'string' | 'number' | 'boolean';
interface Prim { kind: 'primitive'; name: Kind }
function score(p: Prim): number
{
    switch (p.name)
    {
        case 'string': return 1;
        case 'number': return 2;
        default: return 3;
    }
}
export function main(): i32
{
    const p: Prim = { kind: 'primitive', name: 'number' };
    puts("" + score(p));
    return 0 as i32;
}`);
        assert.equal(out, '2\n');
    });
});
