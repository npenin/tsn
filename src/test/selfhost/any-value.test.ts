import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('any / unknown as tagged values', () =>
{
    it('boxes at call boundaries and compares by tag and content', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function same(a: unknown, b: string): boolean { return a === b; }
function sameNumber(a: unknown, b: number): boolean { return a === b; }
export function main(): i32
{
    if (same("x", "x")) puts("string eq");
    if (!same("x", "y")) puts("string ne");
    if (!same(5, "5")) puts("tag differs");
    if (sameNumber(5, 5)) puts("number eq");
    if (!sameNumber(true, 1)) puts("bool vs number");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'string eq\nstring ne\ntag differs\nnumber eq\nbool vs number');
    });

    it('initializers, assignment, return, `as`, truthiness and undefined', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function make(n: number): unknown { if (n > 0) return "str"; return n; }
export function main(): i32
{
    let v: unknown = "hi";
    const s = v as string;
    puts(s);
    v = 5;
    if (v === 5) puts("five");
    const r = make(1);
    const r2 = r as string;
    puts(r2);
    if (v) puts("truthy");
    const u: unknown = undefined;
    if (!u) puts("undefined is falsy");
    if (u === undefined) puts("undef");
    const z: unknown = 0;
    if (!z) puts("zero is falsy");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'hi\nfive\nstr\ntruthy\nundefined is falsy\nundef\nzero is falsy');
    });

    it('typeof reads the tag and narrows', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(x: unknown): void
{
    if (typeof x === 'string')
    {
        const t: string = x;
        puts(t);
    }
    else if (typeof x === 'number')
        puts("number");
    else
        puts("other");
}
export function main(): i32
{
    show("text");
    show(3);
    show(true);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'text\nnumber\nother');
    });

    it('toString on an unknown value and on a plain object', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function name(x: unknown): string { return x.toString(); }
export function main(): i32
{
    puts(name("s"));
    puts(name(42));
    puts(name(true));
    const o = { k: 1 };
    const d = o.toString();
    puts(d);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 's\n42\ntrue\n[object Object]');
    });

    it('boxes a concrete ternary branch when the result is unknown', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function f(t: { [key: string]: unknown }, key: string): unknown
{
    return key === "x" ? "trapped" : t[key];
}
export function main(): i32
{
    const target: { [key: string]: unknown } = {};
    target["a"] = "from target";
    puts(f(target, "x") as string);
    puts(f(target, "a") as string);
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'trapped\nfrom target');
    });
});
