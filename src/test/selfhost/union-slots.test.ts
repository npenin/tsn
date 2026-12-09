import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('heterogeneous unions (tagged slots)', () =>
{
    it('object property typed string | number | boolean', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Lit { value: string | number | boolean }
function show(l: Lit): void
{
    const v = l.value;
    if (typeof v === 'string')
    {
        const s: string = v;
        puts(s);
        return;
    }
    if (typeof v === 'number')
    {
        puts(v.toString());
        return;
    }
    puts("yes");
}
export function main(): i32
{
    show({ value: "hi" });
    show({ value: 42 });
    show({ value: true });
    return 0 as i32;
}`);
        assert.equal(out, 'hi\n42\nyes\n');
    });

    it('a discriminant check in a ternary narrows its true branch', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface P { kind: 'ptr'; to: T }
interface S { kind: 'struct'; name: string }
type T = P | S;
const deep = (t: T): boolean => t.kind === 'ptr' ? t.to.kind === 'struct' || deep(t.to) : false;
export function main(): i32
{
    const p: T = { kind: 'ptr', to: { kind: 'struct', name: 'a' } };
    puts(deep(p) ? "yes" : "no");
    return 0 as i32;
}`);
        assert.equal(out, 'yes\n');
    });

    it('a ternary evaluates only the chosen branch (optional discriminant, nested)', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface P { kind: 'ptr'; to: T }
interface F { kind: 'function'; returnType: T }
interface S { kind: 'struct'; name: string }
type T = P | F | S;
const m = (type: T | undefined): boolean =>
    type?.kind === 'ptr' ? type.to.kind === 'struct' || m(type.to) : type?.kind === 'function' ? m(type.returnType) : false;
export function main(): i32
{
    const p: T = { kind: 'ptr', to: { kind: 'struct', name: 'a' } };
    puts(m(p) ? "yes" : "no");
    return 0 as i32;
}`);
        assert.equal(out, 'yes\n');
    });

    it('an unannotated lambda in super(..) takes its parameter types from the base constructor', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Node { kind: string }
class A
{
    test: (n: Node) => boolean;
    constructor(test: (n: Node) => boolean) { this.test = test; }
}
class B extends A
{
    constructor()
    {
        super((input) => input.kind === 'x');
    }
}
export function main(): i32
{
    const n: Node = { kind: 'x' };
    const b = new B();
    puts(b.test(n) ? "yes" : "no");
    return 0 as i32;
}`);
        assert.equal(out, 'yes\n');
    });
    it('super(..) lambda parameter types follow `extends Base<X>`', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Node { kind: string }
class A<T>
{
    test: (n: T) => boolean;
    constructor(test: (n: T) => boolean) { this.test = test; }
}
class B extends A<Node>
{
    constructor()
    {
        super((input) => input.kind === 'x');
    }
}
export function main(): i32
{
    const n: Node = { kind: 'x' };
    const b = new B();
    puts(b.test(n) ? "yes" : "no");
    return 0 as i32;
}`);
        assert.equal(out, 'yes\n');
    });
    it('super(..) lambda follows a generic alias of a function type', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface N { kind: string }
type Can<A, I extends A = A> = (node: A, n?: number) => node is I;
class P<T extends N = N>
{
    can: Can<N, T>;
    constructor(can: Can<N, T>) { this.can = can; }
}
interface F extends N { x: number }
class Q extends P<F>
{
    constructor() { super((input) => input.kind === 'f'); }
}
export function main(): i32
{
    const q = new Q();
    puts(q ? "yes" : "no");
    return 0 as i32;
}`);
        assert.equal(out, 'yes\n');
    });
    it('`a || b` on one discriminant narrows to the union of both members', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface P { kind: 'ptr'; to: Q }
interface C { kind: 'cstring' }
interface Q { kind: 'i8' | 'i32' }
type T = P | C | { kind: 'float' };
function f(t: T): number
{
    if (t.kind === 'ptr' || t.kind === 'cstring')
        return t.kind === 'ptr' && t.to.kind === 'i8' ? 1 : 2;
    return 3;
}
export function main(): i32
{
    const t: T = { kind: 'cstring' };
    puts(f(t) === 2 ? "ok" : "bad");
    return 0 as i32;
}`);
        assert.equal(out, 'ok\n');
    });
});
