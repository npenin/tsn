import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a call through `any` passing something else where an object is declared', () =>
{
    it('goes through, as in JavaScript: the missing properties read undefined', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Node { name?: string }
function label(index: number, node: Node): string
{
    if (node.name === undefined)
        return 'unnamed';
    return node.name;
}
export function main(): i32
{
    const invoke: any = (index: number, node: Node): string => label(index, node);
    puts(invoke(0, { name: 'a' }) as string);
    puts(invoke(1, [1, 2]) as string);
    puts(invoke(2, 'text') as string);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a\nunnamed\nunnamed');
    });
});
