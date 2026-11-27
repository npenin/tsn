/**
 * Returning borrows (OwnershipExtension, stage 4b).
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-return-borrow.test.js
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
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-ownership-return-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const prelude = `native class Vec { x: i32; y: i32; }
owned function peek(v: borrow readonly Vec): i32 { return v.x; }
owned function bump(v: borrow Vec): void { v.x = v.x + (1 as i32); }
owned function same(v: borrow readonly Vec): borrow readonly Vec { return v; }
owned function mine(v: borrow Vec): borrow(v) Vec { return borrow v; }
owned function longest(a: borrow readonly Vec, b: borrow readonly Vec): borrow(a, b) readonly Vec { if (a.x > b.x) { return a; } return b; }
owned function pick(a: borrow readonly Vec, b: borrow readonly Vec): borrow(a) readonly Vec { return a; }
owned function either(a: borrow readonly Vec, b: borrow readonly Vec): borrow(a, b) readonly Vec { return a.x > b.x ? a : b; }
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
const two = 'let a = new Vec(); let b = new Vec(); ';

describe('returned borrows: callers', () =>
{
    for (const [what, body] of [
        ['a result held and read', two + 'let r = longest(borrow readonly a, borrow readonly b); return r.x + a.x + b.x;'],
        ['an owner not listed changed while the result is used', two + 'let r = pick(borrow readonly a, borrow readonly b); b.x = n; return r.x;'],
        ['a result passed straight to a call', 'let a = new Vec(); bump(mine(borrow a)); return peek(same(borrow readonly a));'],
        ['a write through an exclusive result', 'let a = new Vec(); let r = mine(borrow a); r.x = n; mine(borrow a).y = n; return a.x;'],
        ['an owner changed after the last use of the result', 'let a = new Vec(); let r = same(borrow readonly a); let k = r.x; a.x = n; return k;'],
        ['a conditional borrow', two + 'let r = n > (0 as i32) ? borrow readonly a : borrow readonly b; return r.x;'],
    ] as const)
        it(`accepts ${what}`, () => { compile(owned(body)); });

    it('still releases the owners', () =>
    {
        const ir = compile(owned(two + 'let r = longest(borrow readonly a, borrow readonly b); return r.x;'));
        assert.equal(frees(ir), 2, ir);
    });

    for (const [what, body, message] of [
        ['a change of either listed owner', two + 'let r = longest(borrow readonly a, borrow readonly b); b.x = n; return r.x;', /borrows 'b', which was changed/],
        ['a move of the source while the result is used', 'let a = new Vec(); let r = same(borrow readonly a); let c = move a; return r.x;', /borrows 'a', which was moved/],
        ['a read of the source of an exclusive result', 'let a = new Vec(); let r = mine(borrow a); let k = a.x; return r.x + k;', /borrows 'a', which was read/],
        ['a result outliving its owner', 'let o = new Vec(); let r = same(borrow readonly o); if (n > (0 as i32)) { let a = new Vec(); r = same(borrow readonly a); } return r.x;', /released at the end of its scope/],
        ['a change through a chain of calls', 'let a = new Vec(); let r = same(same(borrow readonly a)); a.x = n; return r.x;', /borrows 'a', which was changed/],
        ['a change after a conditional borrow', two + 'let r = n > (0 as i32) ? borrow readonly a : borrow readonly b; a.x = n; return r.x;', /borrows 'a', which was changed/],
        ['a write through a readonly result', 'let a = new Vec(); same(borrow readonly a).x = n; return n;', /Cannot write through the readonly borrow/],
        ['taking the result by value', 'let a = new Vec(); let v = [same(borrow readonly a)]; return n;', /Cannot move out of a borrow/],
    ] as const)
        it(`rejects ${what}`, () => rejects(owned(body), message));
});

describe('returned borrows: bodies and signatures', () =>
{
    for (const [what, fn, message] of [
        ['a local', 'owned function f(v: borrow Vec): borrow(v) Vec { let a = new Vec(); return borrow a; }', /Returns a borrow of the local 'a'/],
        ['a by-value parameter', 'owned function f(v: Vec, w: borrow Vec): borrow Vec { return borrow v; }', /Returns a borrow of the local 'v'/],
        ['an unlisted parameter', 'owned function f(a: borrow readonly Vec, b: borrow readonly Vec): borrow(a) readonly Vec { return b; }', /'b', which is not in the 'borrow\(a\)'/],
        ['an unlisted parameter through a call', 'owned function f(a: borrow readonly Vec, b: borrow readonly Vec): borrow(a) readonly Vec { return longest(a, b); }', /'b', which is not in/],
        ['an owned value', 'owned function f(v: borrow readonly Vec): borrow readonly Vec { return new Vec(); }', /this does not return one/],
        ['a readonly borrow as exclusive', 'owned function f(v: borrow readonly Vec): borrow Vec { return v; }', /returns an exclusive borrow/],
        ['two candidates and no list', 'owned function f(a: borrow readonly Vec, b: borrow readonly Vec): borrow readonly Vec { return a; }', /Cannot tell what 'f' returns a borrow of/],
        ['a list naming a value parameter', 'owned function f(a: Vec): borrow(a) Vec { return borrow a; }', /not a borrow parameter/],
        ['a borrow without a borrow return type', 'owned function f(v: borrow readonly Vec): Vec { return same(v); }', /needs a 'borrow' return type/],
    ] as const)
        it(`rejects returning ${what}`, () => rejects(`${prelude}${fn}\n${main}`, message));

    it('rejects a method returning a borrow, for now', () =>
        rejects(`${prelude}class Box { owned get(v: borrow readonly Vec): borrow readonly Vec { return v; } }\n${main}`, /cannot return a borrow yet/));
});

describe('returned borrows, native run', { skip: !hasToolchain }, () =>
{
    it('reads and writes through returned borrows', () =>
    {
        const result = build(`${prelude}owned function f(n: i32): i32
{
    let a = new Vec();
    let b = new Vec();
    a.x = n;
    b.x = 2 as i32;
    mine(borrow b).y = 1 as i32;
    let r = longest(borrow readonly a, borrow readonly b);
    return r.x + either(borrow readonly a, borrow readonly b).y + b.x + b.y;
}
function main(): i32 { let i: i32 = 0 as i32; while (i < (1000 as i32)) { f(i); i = i + (1 as i32); } return f(4 as i32); }
`, '-t', process.arch === 'arm64' ? 'arm64' : 'x64');
        assert.ok(result.ok, result.output);
        assert.equal(spawnSync(result.out).status, 7);
    });
});
