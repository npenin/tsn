import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a property declared with the type parameter of an interface', () =>
{
    it('reads back what generic code and object literals wrote', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Result<T> { success: boolean; output?: T | undefined; }
interface Context { pass<T>(output: T): Result<T>; }
class Impl implements Context
{
    pass<T>(output: T): Result<T> { return { success: true, output }; }
}
interface Node { type: string; value: number; }
function wrap(node: Node): Result<Node> { return { success: true, output: node }; }
function run(context: Context, node: Node): Result<Node> { return context.pass(node); }
function unwrap(result: Result<Node>): number
{
    if (!result.output) return -1;
    if ('type' in result.output && result.output.type === 'num')
        return result.output.value;
    return 0;
}
export function main(): i32
{
    const node: Node = { type: 'num', value: 7 };
    const context = new Impl();
    if (unwrap(run(context, node)) === 7) puts("generic"); else puts("generic-wrong");
    if (unwrap(wrap(node)) === 7) puts("literal"); else puts("literal-wrong");
    const empty: Result<Node> = { success: true };
    if (unwrap(empty) === -1) puts("empty"); else puts("empty-wrong");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'generic\nliteral\nempty');
    });
});
