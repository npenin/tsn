import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a method written in an inline object type', () =>
{
    it('takes a class instance that has the method', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class S { has(name: string): boolean { return name === 'a'; } }
function use(t: { has(name: string): boolean }): boolean { return t.has('a'); }
export function main(): i32
{
    puts(use(new S()) ? 'yes' : 'no');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'yes');
    });
});
