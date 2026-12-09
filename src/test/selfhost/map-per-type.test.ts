import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`Map<K, V>` is cloned per type arguments', () =>
{
    it('keeps the key and value types through lookups, walks and copies', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface P { name: string; }
interface Node { kind: 'a' | 'b'; }
function count(kinds: Map<Node['kind'], number>): number { return kinds.get('a') ?? 0; }
function made(): Map<string, number> { return new Map(); }
export function main(): i32
{
    const m = made();
    m.set('a' + 'b', 0).set('c', -2.5);
    console.log(m.get('ab'), m.get('c'), m.get('zz'), m.has('c'));
    console.log(m.get('zz') === undefined, m.get('zz') ?? 7, m.get('ab') ?? 7);
    for (const [k, v] of m) puts(k + '=' + v.toString());
    for (const k of m.keys()) puts(k);
    for (const v of m.values()) puts(v.toString());
    console.log(m, Array.from(m.entries()));
    const flags = new Map<number, boolean>();
    flags.set(1, false).set(2, true);
    console.log(flags.get(1), flags.get(2), flags.get(3), flags.delete(1), flags.size);
    const people = new Map<string, P>();
    people.set('x', { name: 'Ann' });
    console.log(people.get('x')?.name, people.get('y')?.name, new Map(people).size);
    const words = new Map<string, string>();
    words.set('k', 'v' + 'w');
    const text = words.get('k');
    if (text !== undefined) puts(text);
    const lists = new Map<string, number[]>();
    lists.set('l', []);
    lists.get('l')!.push(4);
    console.log(lists.get('l'), [...words]);
    const mixed = new Map<string | number, any>();
    mixed.set('1', 'one').set(1, 2);
    console.log(mixed.get('1'), mixed.get(1), mixed);
    const big = new Map<string, number>();
    for (let i = 0; i < 100; i++) big.set('n' + i, i);
    let sum = 0;
    for (let i = 0; i < 100; i++) { const key = 'n' + i; sum += big.get(key)!; }
    console.log(sum);
    const kinds = new Map<Node['kind'], number>();
    kinds.set('a', 5);
    console.log(count(kinds));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), [
            '0 -2.5 undefined true', 'true 7 0', 'ab=0', 'c=-2.5', 'ab', 'c', '0', '-2.5',
            "Map(2) { 'ab' => 0, 'c' => -2.5 } [ [ 'ab', 0 ], [ 'c', -2.5 ] ]",
            'false true undefined true 1', 'Ann undefined 1', 'vw', "[ 4 ] [ [ 'k', 'vw' ] ]",
            "one 2 Map(2) { '1' => 'one', 1 => 2 }", '4950', '5',
        ].join('\n'));
    });

    it('is readable in a module that did not make the clone', () =>
    {
        const out = runProgram(`
import { holder, type Holder } from './holder.js';
function show(h: Holder): void
{
    console.log(h.items.size, h.items.get('x'), h.items.has('y'), h.seen.size);
    for (const [k, v] of h.items) console.log(k, v.name);
}
export function main(): i32
{
    const h = holder();
    h.add('x');
    show(h);
    return 0 as i32;
}
`, {
            'holder.ts': `
export interface Node { name: string; }
export class Holder
{
    readonly items = new Map<string, Node>();
    readonly seen = new Set<Node>();
    add(name: string): void { const node = { name }; this.items.set(name, node); this.seen.add(node); }
}
export function holder(): Holder { return new Holder(); }
`,
        });
        assert.strictEqual(out.trim(), "1 { name: 'x' } false 1\nx x");
    });
});
