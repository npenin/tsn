import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('ECMAScript runtime: Proxy', () =>
{
    it('(method form) get trap runs, missing trap falls through to the target', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const target: { [key: string]: unknown } = {};
    target["a"] = "from target";
    const p = new Proxy(target, {
        get: (t: { [key: string]: unknown }, key: string): unknown => key === "x" ? "trapped" : t[key]
    });
    puts(p["x"] as string);
    puts(p["a"] as string);
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'trapped\nfrom target');
    });

    it('p[k] and p.k go through the get trap, p[k] = v through the set trap', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const target: { [key: string]: unknown } = {};
    target["a"] = "from target";
    const p = new Proxy(target, {
        get: (t: { [key: string]: unknown }, key: string): unknown => key === "x" ? "trapped" : t[key],
        set: (t: { [key: string]: unknown }, key: string, value: unknown): boolean => { t[key] = value; puts("set " + key); return true; }
    });
    const k = "x";
    puts(p[k] as string);
    puts(p["a"] as string);
    puts(p.x as string);
    p["b"] = "new";
    puts(p["b"] as string);
    puts(target["b"] as string);
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'trapped\nfrom target\ntrapped\nset b\nnew\nnew');
    });

    it('`in` goes through the has trap; on plain objects it tests own and inherited properties', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const target: { [key: string]: unknown } = {};
    target["a"] = "from target";
    const p = new Proxy(target, { has: (t: { [key: string]: unknown }, key: string): boolean => key === "ghost" });
    const k = "g" + "host";
    if (k in p) puts("ghost in proxy");
    if (!("a" in p)) puts("a hidden by trap");
    const plain: { [key: string]: unknown } = {};
    plain["z"] = 1;
    const z = "z";
    if (z in plain) puts("z in plain");
    if (!("q" in plain)) puts("q not in plain");
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'ghost in proxy\na hidden by trap\nz in plain\nq not in plain');
    });

    it('delete goes through the deleteProperty trap; on plain objects it removes the property', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const target: { [key: string]: unknown } = {};
    target["a"] = "x";
    target["b"] = "y";
    const p = new Proxy(target, { deleteProperty: (t: { [key: string]: unknown }, key: string): boolean => { puts("trap " + key); return true; } });
    delete p["a"];
    const k = "b";
    delete p[k];
    if ("a" in p) puts("a still there");
    delete target["a"];
    if (!("a" in target)) puts("a gone");
    if ("b" in target) puts("b kept");
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'trap a\ntrap b\na still there\na gone\nb kept');
    });

    it('is transparent: a proxy used through the record type of its target reaches the traps', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function wrap(t: { [key: string]: unknown }): { [key: string]: unknown }
{
    return new Proxy(t, {
        get: (target: { [key: string]: unknown }, key: string): unknown => key === "x" ? "trapped" : target[key],
        set: (target: { [key: string]: unknown }, key: string, value: unknown): boolean => { puts("set " + key); target[key] = value; return true; },
        has: (target: { [key: string]: unknown }, key: string): boolean => key === "ghost",
        deleteProperty: (target: { [key: string]: unknown }, key: string): boolean => { puts("delete " + key); return true; }
    });
}
export function main(): i32
{
    const e: { [key: string]: unknown } = {};
    e["a"] = "real";
    const w = wrap(e);
    puts(w["a"] as string);
    puts(w["x"] as string);
    const k = "dyn" + "amic";
    w[k] = "written";
    puts(e[k] as string);
    if ("ghost" in w) puts("ghost in w");
    if (!("a" in w)) puts("a hidden");
    delete w["a"];
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'real\ntrapped\nset dynamic\nwritten\nghost in w\na hidden\ndelete a');
    });

    it('handlers written as methods without parameter annotations get their types from ProxyHandler', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function wrap(t: { [key: string]: unknown }): { [key: string]: unknown }
{
    return new Proxy(t, {
        get(target, key)
        {
            return key === "x" ? "trapped" : target[key];
        },
        has(target, key)
        {
            return key === "ghost";
        }
    });
}
export function main(): i32
{
    const e: { [key: string]: unknown } = {};
    e["a"] = "real";
    const w = wrap(e);
    puts(w["x"] as string);
    puts(w["a"] as string);
    if ("ghost" in w) puts("ghost");
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'trapped\nreal\nghost');
    });

    it('Reflect gives the default behavior to fall back on', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const target: { [key: string]: unknown } = {};
    const p = new Proxy(target, {
        get(t, key, receiver)
        {
            if (key === "x")
                return "trapped";
            return Reflect.get(t, key, receiver);
        },
        set(t, key, value, receiver)
        {
            puts("set " + key);
            return Reflect.set(t, key, value, receiver);
        },
        has(t, key)
        {
            return Reflect.has(t, key);
        },
        deleteProperty(t, key)
        {
            puts("delete " + key);
            return Reflect.deleteProperty(t, key);
        }
    });
    p["a"] = "one";
    puts(p["a"] as string);
    puts(p["x"] as string);
    if ("a" in p) puts("a in p");
    delete p["a"];
    if (!("a" in p)) puts("a gone");
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'set a\none\ntrapped\na in p\ndelete a\na gone');
    });

    it('ownKeys feeds Object.keys / Object.values / Object.entries and spread', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const target: { [key: string]: unknown } = {};
    target["a"] = "one";
    target["b"] = "two";
    const plain = new Proxy(target, {});
    const hidden = new Proxy(target, {
        ownKeys(t)
        {
            return ["b"];
        }
    });
    puts(Object.keys(plain).join(","));
    puts(Object.keys(hidden).join(","));
    const values = Object.values(hidden);
    puts(values[0] as string);
    const copy = { ...hidden };
    puts(Object.keys(copy).join(","));
    puts(copy["b"] as string);
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'a,b\nb\ntwo\nb\ntwo');
    });
});
