import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const prelude = `import { puts } from 'std:libc';
native class Vec { x: i32; }
function make(): Vec { let v = new Vec(); v.x = 7 as i32; return v; }
function sum(v: Vec): i32 { return v.x; }
function check(value: i32): void { puts(value == (7 as i32) ? "ok" : "ko"); }
`;

const box = `native class Box<T>
{
    value: T;
    constructor(v: T) { this.value = v; }
    public with<R>(f: (v: T) => R): Box<R> { return new Box<R>(f(this.value)); }
    static map<T, R>(b: Box<T>, f: (v: T) => R): Box<R> { return new Box<R>(f(b.value)); }
    static run<T>(f: () => T): Box<T> { return new Box<T>(f()); }
}
`;

/** each expression must be 7 */
function allSeven(declarations: string, expressions: string[]): void
{
    const body = expressions.map(expression => `    check(${expression});`).join('\n');
    const out = runProgram(`${prelude}${declarations}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`);
    assert.equal(out, 'ok\n'.repeat(expressions.length));
}

describe('generic functions and methods with native classes and callbacks (runtime)', () =>
{
    it('generic function over a callback, explicit and inferred', () =>
    {
        allSeven(`function run<T>(f: () => T): T { return f(); }
function twice<T>(f: () => T): T { run(f); return run<T>(f); }
function again<T>(f: () => T, n: i32): T { if (n > (0 as i32)) { return again(f, n - (1 as i32)); } return f(); }
function apply<T, R>(v: T, f: (x: T) => R): R { return f(v); }
function seven(): i32 { return 7 as i32; }`, [
            'run<Vec>(make).x',
            'run(make).x',
            'run(seven)',
            'twice(make).x',
            'again(make, 3 as i32).x',
            'apply(make(), v => v.x)',
        ]);
    });

    it('generic method of a generic class, explicit and inferred', () =>
    {
        allSeven(`${box}function same(v: i32): i32 { return v; }`, [
            'new Box<Vec>(make()).with<i32>(sum).value',
            'new Box<Vec>(make()).with(sum).value',
            'new Box(make()).with(sum).value',
            'new Box<Vec>(make()).with(v => v.x).value',
            'new Box<Vec>(make()).with(sum).with(same).value',
        ]);
    });

    it('generic static methods of a generic class', () =>
    {
        allSeven(box, [
            'Box.map(new Box<Vec>(make()), sum).value',
            'Box.map<Vec, i32>(new Box<Vec>(make()), sum).value',
            'Box.run<Vec>(make).value.x',
            'Box.run(make).value.x',
        ]);
    });

    it('generic methods of a non-generic class, inherited, and generic functions building a generic class', () =>
    {
        allSeven(`${box}function wrap<T>(v: T): Box<T> { return new Box<T>(v); }
native class Holder
{
    private v: Vec;
    constructor(v: Vec) { this.v = v; }
    apply<R>(f: (x: Vec) => R): R { return f(this.v); }
    again<R>(f: (x: Vec) => R): R { return this.apply<R>(f); }
}
native class Sub extends Holder { constructor(v: Vec) { super(v); } }`, [
            'wrap(make()).value.x',
            'new Holder(make()).again(sum)',
            'new Sub(make()).apply(sum)',
        ]);
    });
});
