import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('comparing members typed as a union of string literals', () =>
{
    it('compares by content', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type Associativity = 'left' | 'right';
interface Op { type: 'infix'; associativity: Associativity; tokenType: string | string[]; }
function make(side: Associativity): Op { return { type: 'infix', associativity: side, tokenType: 'operator' }; }
export function main(): i32
{
    const ops = [make('left'), make('left'), make('right')];
    const associativity = ops[0]!.associativity;
    if (ops.some(o => o.type === 'infix' && o.associativity !== associativity)) puts("mixed"); else puts("same");
    const first = ops.filter(o => o.associativity === associativity).length;
    if (first === 2) puts("two"); else puts("not-two");
    const tokenType = ops[0]!.tokenType;
    if (ops.some(o => o.type === 'infix' && o.tokenType !== tokenType)) puts("token-mixed"); else puts("token-same");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'mixed\ntwo\ntoken-same');
    });
});
