import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('optional chain short-circuit', () =>
{
    it('skips the rest of the chain when the receiver is absent', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Parameter { rest: boolean; }
interface Op { parameters: Parameter[]; operator: string; }
function count(ops: Op[]): number
{
    const operator = ops.length === 1 ? ops[0] : undefined;
    const restCount = operator?.parameters.filter(param => param.rest).length ?? 0;
    return restCount;
}
export function main(): i32
{
    const one: Op = { parameters: [{ rest: true }, { rest: false }], operator: '+' };
    const two: Op = { parameters: [], operator: '-' };
    if (count([one]) === 1) puts("one"); else puts("one-wrong");
    if (count([one, two]) === 0) puts("none"); else puts("none-wrong");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'one\nnone');
    });
});
