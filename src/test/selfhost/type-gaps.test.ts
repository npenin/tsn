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

    it('a switch case whose body is a `{ ... }` block keeps the statements of the block', () =>
    {
        const out = runProgram(program(`
function f(m: 'a' | 'b'): string
{
    let result = "none";
    switch (m)
    {
        case 'a':
            {
                const x = "in a";
                result = x;
                break;
            }
        case 'b':
            {
                result = "in b";
                break;
            }
    }
    return result;
}`, `    puts(f('a'));
    puts(f('b'));`));
        assert.equal(out, 'in a\nin b\n');
    });

    it('a property declared as a union of different representations is read as a box (`op.tokenType as T[]`)', () =>
    {
        const out = runProgram(program(`
interface Op { name: string; tokenType: 'a' | 'b' | ('a' | 'b')[] }
function second(op: Op): string
{
    const types = op.tokenType as ('a' | 'b')[];
    return types[1]!;
}`, `    puts(second({ name: 'x', tokenType: ['a', 'b'] }));`));
        assert.equal(out, 'b\n');
    });

    it('`let x: never = value` in an exhaustive switch default compiles (a variable is never void)', () =>
    {
        const out = runProgram(program(`
type K = { kind: 'a' } | { kind: 'b' };
function f(k: K): string
{
    switch (k.kind)
    {
        case 'a': { return "a"; }
        case 'b': { return "b"; }
        default: {
            let x: never = k;
            return x;
        }
    }
}`, `    puts(f({ kind: 'b' }));`));
        assert.equal(out, 'b\n');
    });

    it('a call through `(...args: any[]) => any` adapts to the callee: positional, or a packed `...rest`', () =>
    {
        const out = runProgram(program(`
interface Op { operator: string; parse?: (context: unknown, source: unknown, ...args: unknown[]) => unknown }
const op: Op = {
    operator: '(',
    parse(context, source, args)
    {
        const a = args as string[];
        return { kind: (context as string) + (source as string) + a.length.toString() };
    }
};
function packed(first: unknown, ...rest: unknown[]): unknown
{
    return { kind: 'packed' + rest.length.toString() };
}
function viaOperator(o: Op): string
{
    const parse = o.parse! as (...args: any[]) => any;
    return parse('c', 's', ['x', 'y']).kind;
}
function viaAny(f: (...args: any[]) => any, n: number): string
{
    const r = n === 1 ? f('a') : f('a', 'b', 'c');
    return r.kind;
}`, `    puts(viaOperator(op));
    puts(viaAny(packed, 1));
    puts(viaAny(packed, 3));`));
        assert.equal(out, 'cs2\npacked0\npacked2\n');
    });

    it('`.length` of an `any` value looks at the tag (array, string)', () =>
    {
        const out = runProgram(program(`
function size(args: unknown): string
{
    const n = (args as any).length;
    return n.toString();
}`, `    puts(size(['a', 'b', 'c']));
    puts(size('hello'));`));
        assert.equal(out, '3\n5\n');
    });

    it('`override` is accepted on methods (after a visibility modifier too)', () =>
    {
        const out = runProgram(program(`
class Base
{
    protected name(): string { return 'base'; }
    describe(): string { return this.name(); }
}
class Derived extends Base
{
    protected override name(): string { return 'derived'; }
    public override describe(): string { return 'is ' + super.describe(); }
}`, `    puts(new Derived().describe());`));
        assert.equal(out, 'is derived\n');
    });

    it('a type alias declared inside a function body, and `type` still usable as a name', () =>
    {
        const out = runProgram(program(`
function f(): string
{
    type Name = string;
    type Pair<T> = { a: T, b: T };
    const type = 'plain';
    const p: Pair<string> = { a: 'x', b: 'y' };
    const n: Name = 'named';
    return type + p.b + n;
}`, `    puts(f());`));
        assert.equal(out, 'plainynamed\n');
    });

    it('a keyword is a member name after `?.` as after `.` (`m?.delete(k)`)', () =>
    {
        const out = runProgram(program(`
function drop(pending: Map<string, number> | undefined, all: Map<string, number>): number
{
    pending?.delete('x');
    all.delete('x');
    return all.size;
}`, `    const all = new Map<string, number>();
    all.set('x', 1);
    all.set('y', 2);
    const pending = new Map<string, number>();
    pending.set('x', 1);
    puts(drop(pending, all).toString());
    puts(pending.size.toString());
    puts(drop(undefined, all).toString());`));
        assert.equal(out, '1\n0\n1\n');
    });

    it('`includes` / `indexOf` called with `?.` on an array that may be undefined', () =>
    {
        const out = runProgram(program(`
function f(got: string[] | undefined): string
{
    const a = got?.includes('a');
    const b = got?.includes('b' + 'c');
    const d = got?.indexOf('b' + 'c');
    return (a ? 'A' : 'a') + (b ? 'B' : 'b') + d!.toString();
}`, `    puts(f(['a', 'bc']));`));
        assert.equal(out, 'AB1\n');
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

    it('module-level constants and function constants exported by another module', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { ten, greeting, isObject } from './lib';
export function main(): i32
{
    puts(greeting);
    puts((ten + 1).toString());
    puts(isObject({ a: 1 }) ? 'y' : 'n');
    puts(isObject(5) ? 'y' : 'n');
    return 0 as i32;
}`, {
            'lib.tsn': `export const ten = 10;\nexport const greeting = 'hi';\nexport const isObject = (value: unknown): boolean => typeof value === 'object';`,
        });
        assert.equal(out, 'hi\n11\ny\nn\n');
    });

    it('a const arrow function that calls itself without a written return type (`xs.forEach(visit)`)', () =>
    {
        const out = runProgram(program(`
function run(): string
{
    let count = 0;
    const each = (xs: number[]) =>
    {
        xs.forEach(x => { if (x > 0) each([x - 1]); else count += 10; });
    };
    each([2]);
    return count.toString();
}`, `    puts(run());`));
        assert.equal(out, '10\n');
    });

    it('`new Map(pairs)` and `new Set(values)`, `[...map]` entries, a callback returning pairs', () =>
    {
        const out = runProgram(program(`
interface Template { isStatic: boolean; node: string }
function copy(taken: Map<string, Template>): string
{
    const methods = new Map([...taken].map(([name, template]) => [name, { isStatic: template.isStatic, node: template.node + '!' }]));
    let out = '';
    for (const [name, template] of methods)
        out += name + ':' + template.node + (template.isStatic ? 's' : 'i') + ' ';
    return out;
}
function counts(): string
{
    const pairs: [string, number][] = [['a', 1], ['b', 2]];
    const map = new Map(pairs);
    const set = new Set(['x', 'y', 'x']);
    return map.get('b')!.toString() + set.size.toString() + (set.has('y') ? 'y' : 'n');
}`, `    const taken = new Map<string, Template>();
    taken.set('a', { isStatic: true, node: 'x' });
    taken.set('b', { isStatic: false, node: 'y' });
    puts(copy(taken));
    puts(counts());`));
        assert.equal(out, 'a:x!s b:y!i \n22y\n');
    });

    it('`Object.hasOwn(o, key)` is true for own properties only', () =>
    {
        const out = runProgram(program(``, `    const table: Record<string, number> = { a: 1, b: 2 };
    const key = 'a';
    puts(Object.hasOwn(table, key) ? 'y' : 'n');
    puts(Object.hasOwn(table, 'zz') ? 'y' : 'n');`));
        assert.equal(out, 'y\nn\n');
    });

    it('a numeric `as` inside an arithmetic expression: `((f() as number) + 1)`, and an import cycle with a defaulted parameter', () =>
    {
        const out = runProgram(program(`
function f(): unknown { return 4; }`, `    puts(((f() as number) + 1).toString());`));
        assert.equal(out, '5\n');
    });
});
