import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a getter read through an untyped value', () =>
{
    it('is called, like through a typed one', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(label: string, v: boolean): void { puts(label + (v ? ' yes' : ' no')); }
enum Kind { A = 'a', B = 'b' }
class Base { }
class Node1 extends Base
{
    public get type(): Kind.A { return Kind.A; }
    public get plain(): string { return 'p'; }
    public name: string = 'n';
}
export function main(): i32
{
    const o: any = new Node1();
    show('getter', o.plain === 'p');
    show('enum member getter', o.type === 'a');
    show('field', o.name === 'n');
    show('missing', o.nothing === undefined);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'getter yes\nenum member getter yes\nfield yes\nmissing yes');
    });
});
