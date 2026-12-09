import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

// a class has a name of its own in the whole compilation: two modules may each declare `Node`
describe('classes with the same name in two modules', () =>
{
    const a = `
export class Node
{
    value: number;
    next: Node | undefined;
    constructor(value: number) { this.value = value; }
    show(): string { return 'a' + this.value; }
    static make(): Node { return new Node(1); }
}
export function chain(): Node { const head = new Node(10); head.next = new Node(11); return head; }
`;
    const b = `
export class Node
{
    label: string;
    constructor(label: string) { this.label = label; }
    show(): string { return 'b' + this.label; }
    static make(): Node { return new Node('x'); }
}
export class Leaf extends Node
{
    show(): string { return 'leaf ' + this.label; }
}
export function build(): Node { return new Leaf('z'); }
`;

    it('each keeps its own members, constructor and static methods', () =>
    {
        const out = runProgram(`
import { Node, chain } from './a.js';
import { Node as Other, Leaf, build } from './b.js';

export function main(): i32
{
    const x = new Node(3);
    const y = new Other('q');
    const head = chain();
    console.log(x.show(), y.show(), Node.make().show(), Other.make().show());
    console.log(head.next!.show(), new Leaf('w').show(), build().show());
    return 0 as i32;
}
`, { 'a.tsn': a, 'b.tsn': b });
        assert.equal(out, 'a3 bq a1 bx\na11 leaf w leaf z\n');
    });

    it('an import under another name still names the class it imports', () =>
    {
        const out = runProgram(`
import { Node as N } from './a.js';

export function main(): i32
{
    const n: N = new N(5);
    console.log(n.show());
    return 0 as i32;
}
`, { 'a.tsn': a });
        assert.equal(out, 'a5\n');
    });
});
