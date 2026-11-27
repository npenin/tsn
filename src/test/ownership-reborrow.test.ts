/**
 * Reborrows, borrows through `this` and two-phase borrows (OwnershipExtension, stage 4d).
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-reborrow.test.js
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const cli = path.resolve(here, '../cli.js');
const ownershipExtension = path.resolve(here, '../extensions/ownership.js');
const hasToolchain = spawnSync('llc', ['--version']).status === 0 && spawnSync('clang', ['--version']).status === 0;

let dir: string;
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-ownership-reborrow-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const prelude = `native class Item { n: i32; }
owned native class Vec {
    count: i32; sum: i32; item: Item;
    public len(): i32 { return this.count; }
    public push(x: i32): void { this.count = this.count + (1 as i32); this.sum = this.sum + x; }
    public pushTwice(x: i32): void { this.push(x); this.push(this.len()); }
    public self(): borrow(this) readonly Vec { return this; }
    public selfMut(): borrow(this) Vec { return this; }
    public first(): borrow readonly Item { return borrow readonly this.item; }
    public absorb(o: borrow readonly Vec): void { this.sum = this.sum + o.sum; }
    public total(o: borrow readonly Vec): i32 { return this.sum + o.sum; }
}
native class Chain { n: i32; next: Chain; }
owned native class Named { name: string; k: i32; public touchName(): i32 { let t = this.name.toString(); return this.k; } }
owned function peek(v: borrow readonly Vec): i32 { return v.sum; }
owned function bump(v: borrow Vec): void { v.sum = v.sum + (1 as i32); }
owned function eat(v: Vec): i32 { return v.sum; }
`;
const main = 'function main(): i32 { return 0 as i32; }\n';

function build(source: string, ...args: string[]): { ok: boolean, output: string, out: string }
{
    const input = path.join(dir, 'input.tsn');
    const out = path.join(dir, 'out');
    fs.writeFileSync(input, source);
    fs.rmSync(out, { force: true });
    const result = spawnSync(process.execPath, [cli, input, '-o', out, '-e', ownershipExtension, ...args], { encoding: 'utf8', cwd: repoRoot });
    return { ok: result.status === 0, output: (result.stdout ?? '') + (result.stderr ?? ''), out };
}

const owned = (body: string) => `${prelude}owned function f(n: i32): i32\n{\n${body}\n}\n${main}`;

function compile(source: string): string
{
    const result = build(source);
    assert.ok(result.ok, result.output);
    const ir = /define [^\n]*@f\([\s\S]*?\n}/.exec(fs.readFileSync(result.out, 'utf8'))?.[0];
    assert.ok(ir, 'no @f in the output');
    return ir;
}

function rejects(source: string, message: RegExp): void
{
    const result = build(source);
    assert.ok(!result.ok, 'expected a compile error');
    assert.match(result.output, message);
}

const frees = (ir: string) => ir.match(/call void @free\(/g)?.length ?? 0;
const dead = (owner: string) => new RegExp(`borrows '${owner}', which was`);

describe('reborrows', () =>
{
    for (const [what, body] of [
        ['an exclusive reference usable after its reborrow', 'let a = new Vec(); let r = borrow a; let s = borrow r; bump(s); bump(r); return a.sum;'],
        ['a readonly reborrow read along with its source', 'let a = new Vec(); let r = borrow a; let s = borrow readonly r; return s.sum + r.sum;'],
        ['a reborrow passed to a call, then the source', 'let a = new Vec(); let r = borrow a; bump(borrow r); bump(r); return r.sum;'],
        ['a reborrow of a reborrow', 'let a = new Vec(); let r = borrow a; let s = borrow r; let t = borrow s; bump(t); bump(s); bump(r); return a.sum;'],
        ['a borrow of a field', 'let a = new Vec(); let i = borrow a.item; i.n = n; return a.count;'],
        ['a reference moved down a chain in a loop', 'let a = new Chain(); let c = borrow a; let i: i32 = 0 as i32; while (i < n) { c = borrow c.next; i = i + (1 as i32); } c.n = n; return c.n;'],
        ['a method of a field', 'let a = new Named(); return a.touchName() + a.touchName();'],
        ['a borrow of a field through a reference', 'let a = new Vec(); let r = borrow a; let i = borrow r.item; i.n = n; r.count = n; return a.count;'],
    ] as const)
        it(`accepts ${what}`, () => { compile(owned(body)); });

    for (const [what, body, message] of [
        ['using a reborrow after its source changed', 'let a = new Vec(); let r = borrow a; let s = borrow r; r.sum = n; return s.sum;', dead('a')],
        ['using an exclusive reborrow after its source was read', 'let a = new Vec(); let r = borrow a; let s = borrow r; let k = r.sum; return s.sum + k;', dead('a')],
        ['using a reborrow after the owner changed', 'let a = new Vec(); let r = borrow a; let s = borrow readonly r; a.sum = n; return s.sum;', dead('a')],
        ['an exclusive reborrow of a readonly reference', 'let a = new Vec(); let r = borrow readonly a; let s = borrow r; return n;', /readonly borrow/],
        ['using a field borrow after the owner changed', 'let a = new Vec(); let i = borrow readonly a.item; a.count = n; return i.n;', dead('a')],
        ['moving the owner of a borrowed field', 'let a = new Vec(); let i = borrow readonly a.item; eat(a); return i.n;', dead('a')],
        ['a write through a readonly field borrow', 'let a = new Vec(); let i = borrow readonly a.item; i.n = n; return n;', /readonly borrow/],
    ] as const)
        it(`rejects ${what}`, () => rejects(owned(body), message));
});

describe('methods borrow `this`', () =>
{
    it('keeps releasing an owner whose methods were called', () =>
    {
        const ir = compile(owned('let a = new Vec(); a.push(n); a.pushTwice(n); return a.len();'));
        assert.equal(frees(ir), 1, ir);
    });

    for (const [what, body] of [
        ['a readonly method while borrowed readonly', 'let a = new Vec(); let r = borrow readonly a; let k = a.len(); return r.sum + k;'],
        ['a changing method after the last use of a borrow', 'let a = new Vec(); let r = borrow readonly a; let k = r.sum; a.push(k); return k;'],
        ['a readonly method through a readonly reference', 'let a = new Vec(); let r = borrow readonly a; return r.len();'],
        ['a changing method through an exclusive reference', 'let a = new Vec(); let r = borrow a; r.push(n); return r.len();'],
        ['two-phase: the receiver read by an argument', 'let a = new Vec(); a.push(a.len()); return a.sum;'],
        ['two-phase through a reference', 'let a = new Vec(); let r = borrow a; r.push(r.len()); r.push(r.count); return a.sum;'],
        ['two readonly borrows of one value in a call', 'let a = new Vec(); return a.total(borrow readonly a);'],
        ['a borrow returned by a method', 'let a = new Vec(); let r = a.self(); return r.sum + a.sum;'],
        ['a method on a returned borrow', 'let a = new Vec(); a.selfMut().push(n); return a.sum;'],
        ['a borrow of a field returned by a method', 'let a = new Vec(); let i = a.first(); return i.n;'],
    ] as const)
        it(`accepts ${what}`, () => { compile(owned(body)); });

    for (const [what, body, message] of [
        ['a changing method while borrowed', 'let a = new Vec(); let r = borrow readonly a; a.push(n); return r.sum;', dead('a')],
        ['a method that changes through another one', 'let a = new Vec(); let r = borrow readonly a; a.pushTwice(n); return r.sum;', dead('a')],
        ['a changing method on a readonly reference', 'let a = new Vec(); let r = borrow readonly a; r.push(n); return n;', /Cannot call 'push' on a readonly borrow/],
        ['a method on a moved value', 'let a = new Vec(); eat(a); return a.len();', /moved value 'a'/],
        ['an argument that moves the receiver', 'let a = new Vec(); a.push(eat(a)); return n;', /receiver of this call/],
        ['an argument that changes the receiver', 'let a = new Vec(); a.push(a.pushTwice(n)); return n;', /receiver of this call/],
        ['the receiver also borrowed by an argument of a changing method', 'let a = new Vec(); a.absorb(borrow readonly a); return n;', /another one of the same call/],
        ['using a returned borrow after the receiver changed', 'let a = new Vec(); let r = a.self(); a.push(n); return r.sum;', dead('a')],
        ['using a returned field borrow after the receiver moved', 'let a = new Vec(); let i = a.first(); eat(a); return i.n;', dead('a')],
        ['an exclusive result from a readonly reference', 'let a = new Vec(); let r = borrow readonly a; let s = r.selfMut(); return s.sum;', /Cannot call 'selfMut'/],
    ] as const)
        it(`rejects ${what}`, () => rejects(owned(body), message));

    for (const [what, method, message] of [
        ['keeping `this`', 'public leak(): void { let l = [this]; }', /./],
        ['returning `this` without a borrow type', 'public leak(): Box { return this; }', /needs a 'borrow' return type/],
        ['returning a borrow of `this` that is not listed', 'public pick(o: borrow readonly Box): borrow(o) readonly Box { return this; }', /not in the 'borrow\(o\)'/],
        ['an elided return borrow with two candidates', 'public pick(o: borrow readonly Box): borrow readonly Box { return this; }', /Cannot tell/],
    ] as const)
        it(`rejects ${what}`, () => rejects(`owned native class Box { n: i32; ${method} }\n${main}`, message));
});

describe('reborrows and methods, native run', { skip: !hasToolchain }, () =>
{
    it('runs methods, two-phase calls and returned borrows', () =>
    {
        const result = build(`${prelude}owned function f(n: i32): i32
{
    let a = new Vec();
    a.push(n);
    a.push(a.len());
    let r = borrow a;
    let s = borrow r;
    s.pushTwice(1 as i32);
    r.selfMut().push(r.len());
    return a.self().sum + a.len();
}
function main(): i32 { let i: i32 = 0 as i32; while (i < (1000 as i32)) { f(i); i = i + (1 as i32); } return f(2 as i32); }
`, '-t', process.arch === 'arm64' ? 'arm64' : 'x64');
        assert.ok(result.ok, result.output);
        // sum: 2 + 1 + 1 + 3 + 4 = 11, len: 5
        assert.equal(spawnSync(result.out).status, 16);
    });
});
