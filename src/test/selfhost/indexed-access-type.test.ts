import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('indexed access types', () =>
{
    it('`Ctx["tokens"]` is the declared type of that property', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Ctx { tokens: number[] = []; }
function add(tokens: Ctx['tokens']): number
{
    tokens.push(4);
    tokens.push(5);
    return tokens.length;
}
export function main(): i32
{
    const c = new Ctx();
    puts("" + add(c.tokens));
    return 0 as i32;
}`);
        assert.equal(out, '2\n');
    });
});
