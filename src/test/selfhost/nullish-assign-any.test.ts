import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`??=` on an `any` value', () =>
{
    it('gives a value of type `any`, not `never`', () =>
    {
        const out = runProgram(`
export function main(): i32
{
    const holder: any = {};
    const list = holder.items ??= [];
    list.push('a');
    console.log(list.length, holder.items.length);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '1 1');
    });
});
