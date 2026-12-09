import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('dynamic keys', () =>
{
    it('reads and writes properties with a runtime string key', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const o: { [key: string]: number } = {};
    const k = "a" + "b";
    o[k] = 5;
    o["c"] = 6;
    o[k] = o[k] + 1;
    puts(o[k].toString());
    puts(o["c"].toString());
    puts(o["ab"].toString());
    return 0 as i32;
}`);
        assert.match(out, /^6\n6\n6\n$/);
    });

    it('stores tagged values in a record of unknown (constant and runtime keys)', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const t: { [key: string]: unknown } = {};
    const k = "d" + "yn";
    t["a"] = "x";
    t["n"] = 5;
    t[k] = "y";
    puts(t["a"] as string);
    const n = t["n"] as number;
    puts(n.toString());
    puts(t[k] as string);
    const u = t["a"];
    if (typeof u === "string") puts("is string");
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'x\n5\ny\nis string');
    });

    it('calls a method through a name computed at run time; the result is boxed by the closure\'s return kind', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Plugin
{
    name: string;
    constructor(name: string) { this.name = name; }
    can_parse(n: number): boolean { return n > 2; }
    describe(prefix: string): string { return prefix + this.name; }
    twice(n: number): number { return n * 2; }
}
export function main(): i32
{
    const plugin = new Plugin("p1");
    const phase = "parse";
    const check = plugin["can_" + phase]?.(5);
    if (check) puts("can parse");
    const missing = plugin["can_" + "emit"]?.(5);
    if (!missing) puts("no emit");
    const text = plugin["desc" + "ribe"]("hello ") as string;
    puts(text);
    const doubled = plugin["tw" + "ice"](21) as number;
    puts(doubled.toString());
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'can parse\nno emit\nhello p1\n42');
    });
});
