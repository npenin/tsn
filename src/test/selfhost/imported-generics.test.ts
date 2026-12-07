import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const lend = `export native class Lend<T>
{
    value: T;
    constructor(v: T) { this.value = v; }
    public with<R>(f: (v: T) => R): Lend<R> { return new Lend<R>(f(this.value)); }
    static run<T>(f: () => T): Lend<T> { return new Lend<T>(f()); }
}
`;
const vec = `export native class Vec { x: i32; constructor() { this.x = 7 as i32; } }
`;
const main = (imports: string, body: string, extra = ''): string => `import { puts } from 'std:libc';
${imports}
export function main(): i32
{
${body}
    return 0 as i32;
}
${extra}`;

describe('generic classes and their methods (runtime)', () =>
{
    it('can be declared before the class used as their type argument', () =>
    {
        const declarations = `${lend}${vec}function make(): Vec { return new Vec(); }
function sum(v: Vec): i32 { return v.x; }`.replace(/^export /gm, '');
        const out = runProgram(main(declarations, `
    const h: Lend<Vec> = Lend.run(make);
    const n: Lend<i32> = h.with(sum);
    if (n.value == (7 as i32)) puts("ok");`));
        assert.equal(out, 'ok\n');
    });

    it('imported: static and instance generic methods, with the type argument declared later', () =>
    {
        const out = runProgram(main(`import { Lend as L } from './lend';
function make(): Vec { return new Vec(); }
function sum(v: Vec): i32 { return v.x; }`, `
    const h: L<Vec> = L.run(make);
    const n: L<i32> = h.with(sum);
    if (n.value == (7 as i32)) puts("static and method");
    if (new L(21 as i32).value == (21 as i32)) puts("inferred");`, vec.replace('export ', '')), { 'lend.tsn': lend });
        assert.equal(out, 'static and method\ninferred\n');
    });

    it('imported: modules share the clones, also one that does not import the template', () =>
    {
        const out = runProgram(main(`import { Vec } from './vec';
import { produce, read } from './one';
import { wrap } from './two';
function sum(v: Vec): i32 { return v.x; }`, `
    const a = produce();
    const b = wrap();
    if (read(a) == (7 as i32)) puts("one reads its own");
    if (read(b) == (9 as i32)) puts("one reads two's");
    if (a.with(sum).value == (7 as i32)) puts("method on a value from elsewhere");`), {
            'lend.tsn': lend,
            'vec.tsn': vec,
            'one.tsn': `import { Lend } from './lend';
import { Vec } from './vec';
function make(): Vec { return new Vec(); }
export function produce(): Lend<Vec> { return Lend.run(make); }
export function read(l: Lend<Vec>): i32 { return l.value.x; }
`,
            'two.tsn': `import { Lend } from './lend';
import { Vec } from './vec';
export function wrap(): Lend<Vec> { const v = new Vec(); v.x = 9 as i32; return new Lend<Vec>(v); }
`,
        });
        assert.equal(out, "one reads its own\none reads two's\nmethod on a value from elsewhere\n");
    });

    it('imported through a re-export: nested templates and what the module imports and exports', () =>
    {
        const out = runProgram(main(`import { Box } from './index';
import { own } from './box';
function double(x: i32): i32 { return x * (2 as i32); }`, `
    const a = new Box(21 as i32);
    if (a.map(double).get() == (42 as i32)) puts("mapped");
    a.hello();
    if (own() == (3 as i32)) puts("own");`), {
            'index.tsn': `export { Box } from './box';
`,
            'box.tsn': `import { puts } from 'std:libc';
export function shout(s: string): void { puts(s + "!"); }
export native class Inner<T> { v: T; constructor(v: T) { this.v = v; } }
export native class Box<T>
{
    inner: Inner<T>;
    constructor(v: T) { this.inner = new Inner<T>(v); }
    get(): T { return this.inner.v; }
    hello(): void { puts("hello"); shout("hey"); }
    map<R>(f: (v: T) => R): Box<R> { return new Box<R>(f(this.inner.v)); }
}
export function own(): i32 { return new Box<i32>(3 as i32).get(); }
`,
        });
        assert.equal(out, 'mapped\nhello\nhey!\nown\n');
    });

    it('listed export, and an exported generic class nobody instantiates', () =>
    {
        const out = runProgram(main(`import { Box, mine } from './box';`, `
    const b = new Box<Box<i32>>(mine());
    if (b.v.v == (4 as i32)) puts("ok");`), {
            'box.tsn': `native class Box<T> { v: T; constructor(v: T) { this.v = v; } }
export native class Unused<T> { v: T; show(): string { return this.v.toString(); } }
export function mine(): Box<i32> { return new Box<i32>(4 as i32); }
export { Box };
`,
        });
        assert.equal(out, 'ok\n');
    });

    it('reports a template that uses something its module does not export', () =>
    {
        assert.throws(() => runProgram(main(`import { Box } from './box';`, `
    new Box<i32>(1 as i32);`), {
            'box.tsn': `function secret(): i32 { return 1 as i32; }
export native class Box<T> { v: T; constructor(v: T) { this.v = v; } peek(): i32 { const kept: T = this.v; return secret(); } }
`,
        }), /its module must export 'secret'/);
    });
});
