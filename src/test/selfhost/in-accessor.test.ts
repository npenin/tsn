import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`key in object` with a getter', () =>
{
    it('is true for an accessor of the class or of its base', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Base
{
    get type(): string { return 'const'; }
}
class Leaf extends Base
{
    value: number = 1;
}
function has(node: unknown, key: string): void
{
    puts(key in (node as object) ? 'yes' : 'no');
}
export function main(): i32
{
    has(new Leaf(), 'type');
    has(new Leaf(), 'value');
    has(new Leaf(), 'typ');
    has(new Leaf(), 'types');
    const direct = new Leaf();
    puts('type' in direct ? 'yes' : 'no');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'yes\nyes\nno\nno\nyes');
    });
});
