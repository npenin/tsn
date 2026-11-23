import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (extra: string, body: string): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('type gaps found compiling the compiler', () =>
{
    it('a cast to an intersection inside an array literal keeps its type (elements were inferred twice)', () =>
    {
        const out = runProgram(program(`
interface Info { name: string }
function width(info: Info): number
{
    const t = ["k", (info as Info & { extra?: string }).extra];
    return t.length;
}`, `    puts(width({ name: "n" }).toString());`));
        assert.equal(out, '2\n');
    });

    it('an interface merged into a class (declaration merging) gives it that interface\'s members', () =>
    {
        const out = runProgram(program(`
type Bag = { [key: string]: number };
interface Plugin extends Bag
{
}
class Plugin
{
    constructor(n: number)
    {
        this['can_x'] = n;
    }
}`, `    const p = new Plugin(4);\n    puts("ok");`));
        assert.equal(out, 'ok\n');
    });

    it('a field typed by an unresolved conditional alias (Parameters<T>) lowers to an erased slot', () =>
    {
        const out = runProgram(program(`
type P<T> = T extends (a: infer A) => unknown ? [A] : never;
class L<T extends (...args: unknown[]) => unknown>
{
    public readonly parameters: P<T>;
    constructor(public readonly body: number, ...parameters: P<T>)
    {
        this.parameters = parameters;
    }
}`, `    puts("ok");`));
        assert.equal(out, 'ok\n');
    });

    it('for..of over a Map iterates its entries, over a Set its values', () =>
    {
        const out = runProgram(program('', `
    const m = new Map<string, number>();
    m.set("a", 1);
    m.set("b", 2);
    let total = 0;
    for (const [k, v] of m)
    {
        puts(k);
        total += v;
    }
    puts(total.toString());
    const s = new Set<string>();
    s.add("x");
    for (const e of s)
        puts(e);`));
        assert.equal(out, 'a\nb\n3\nx\n');
    });

    it('a method call through a cast to an alias of a generic class finds the class (aliases survive to emit)', () =>
    {
        const out = runProgram(program(`
class Ctx<T, P extends string>
{
    getType(n: number): number { return n + 1; }
}
type CtxAlias = Ctx<number, 'x'>;
function read(holder: unknown, n: number): number
{
    return (holder as CtxAlias).getType(n);
}`, `    puts(read(new Ctx<number, 'x'>(), 4).toString());`));
        assert.equal(out, '5\n');
    });

    it('a method called through an INTERFACE-typed receiver works on a plain class instance and on an object literal (method closures)', () =>
    {
        const out = runProgram(program(`
interface Reader { getType(n: number): number }
class Ctx
{
    offset = 10;
    getType(n: number): number { return n + this.offset; }
}
function read(reader: Reader, n: number): number
{
    return reader.getType(n);
}`, `    puts(read(new Ctx(), 4).toString());
    const literal: Reader = { getType: (n: number): number => n * 2 };
    puts(read(literal, 4).toString());`));
        assert.equal(out, '14\n8\n');
    });

    it('a check on a member path (`t.parent.kind`) narrows that path, inside a narrowed switch case', () =>
    {
        const out = runProgram(program(`
interface Prim { kind: 'primitive'; name: string }
interface Other { kind: 'other' }
interface Lit { kind: 'literal'; parent: Prim | Other }
type T = Lit | Prim;
function f(type: T): string
{
    switch (type.kind)
    {
        case 'literal':
            if (type.parent.kind === 'primitive')
                return type.parent.name;
            return "no";
        default:
            return "d";
    }
}`, `    puts(f({ kind: 'literal', parent: { kind: 'primitive', name: "n" } }));`));
        assert.equal(out, 'n\n');
    });

    it('`a?.kind` on a union that contains undefined and several object types', () =>
    {
        const out = runProgram(program(`
interface A { kind: 'a' }
interface B { kind: 'b' }
interface C { kind: 'c' }
function name(value: A | B | undefined | C): string
{
    switch (value?.kind)
    {
        case 'b':
            return "b";
        default:
            return "other";
    }
}`, `    puts(name({ kind: 'b' }));
    puts(name(undefined));`));
        assert.equal(out, 'b\nother\n');
    });
    it('class members typed by names of their own module resolve through a type-only import', () =>
    {
        const out = runProgram(`
import type { Holder } from './holder';
import { puts } from 'std:libc';
function add(h: Holder): void { h.block!.items.push({ kind: 'x' }); }
export function main(): i32
{
    puts("ok");
    return 0 as i32;
}`, {
            'ast.tsn': `export interface Item { kind: string }\nexport interface Block { items: Item[] }`,
            'holder.tsn': `import type { Block } from './ast';\nexport class Holder { constructor(public block: Block | null) {} }`,
        });
        assert.equal(out, 'ok\n');
    });
});
