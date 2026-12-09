import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a value narrowed to an object that is not a plain one', () =>
{
    it('reads no property, and lists the elements of an array', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type Node = Record<string, unknown>;
function isObject(value: unknown): value is Node
{
    return typeof value === 'object' && value !== null;
}
let found: number = 0;
function visit(value: unknown): void
{
    if (!isObject(value))
        return;
    const node = value as Node;
    if (node.kind === 'name')
        found = found + 1;
    for (const [key, child] of Object.entries(node))
        visit(child);
}
export function main(): i32
{
    const tree: any = { list: [{ kind: 'name' }, { kind: 'other' }, [{ kind: 'name' }]], map: new Map<string, string>(), text: 'x' };
    visit(tree);
    puts(found.toString());
    puts(Object.keys(tree.list as object).join(','));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '2\n0,1,2');
    });
});
