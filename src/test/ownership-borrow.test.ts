/**
 * Borrows within one function (OwnershipExtension, stage 4a).
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-borrow.test.js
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
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-ownership-borrow-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const prelude = `native class Vec { x: i32; y: i32; }
owned function peek(v: borrow readonly Vec): i32 { return v.x; }
owned function bump(v: borrow Vec): void { v.x = v.x + (1 as i32); }
owned function both(a: borrow readonly Vec, b: borrow readonly Vec): i32 { return a.x + b.y; }
owned function two(a: borrow Vec, b: borrow readonly Vec): i32 { return a.x + b.y; }
owned function eat(v: Vec): i32 { return v.x; }
function plain(v: Vec): i32 { return v.x; }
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

describe('borrows: accepted', () =>
{
    for (const [what, body] of [
        ['two readonly borrows with reads of the owner', 'let a = new Vec(); let r = borrow readonly a; let s = borrow readonly a; return r.x + s.x + a.x;'],
        ['a write through an exclusive borrow, then the owner again', 'let a = new Vec(); let r = borrow a; r.x = n; return a.x;'],
        ['the owner changed after the last use of a borrow', 'let a = new Vec(); let r = borrow readonly a; let k = r.x; a.x = n; return k;'],
        ['a move after the last use of a borrow', 'let a = new Vec(); let r = borrow readonly a; let k = r.x; return eat(a) + k;'],
        ['borrows passed one call after the other', 'let a = new Vec(); bump(borrow a); bump(borrow a); return peek(borrow readonly a);'],
        ['the same value borrowed readonly twice in a call', 'let a = new Vec(); return both(borrow readonly a, borrow readonly a);'],
        ['a reference passed on to calls', 'let a = new Vec(); let r = borrow a; bump(r); bump(r); return peek(borrow readonly r) + peek(r);'],
        ['a readonly reference copied', 'let a = new Vec(); let r = borrow readonly a; let s = r; return r.x + s.x;'],
        ['a reference reassigned to another owner', 'let a = new Vec(); let b = new Vec(); let r = borrow a; r.x = n; r = borrow b; a.x = n; return r.x;'],
        ['a borrow of a local that lives as long', 'let a = new Vec(); if (n > (0 as i32)) { let r = borrow a; r.x = n; } return a.x;'],
    ] as const)
        it(what, () => { compile(owned(body)); });

    it('keeps releasing an owner that was only borrowed', () =>
    {
        const ir = compile(owned('let a = new Vec(); bump(borrow a); let r = borrow readonly a; return r.x + peek(r);'));
        assert.equal(frees(ir), 1, ir);
    });

    it('does not release through a borrow parameter', () =>
    {
        const ir = compile(`${prelude}owned function f(v: borrow Vec): i32 { bump(v); return v.x; }\n${main}`);
        assert.equal(frees(ir), 0, ir);
    });
});

describe('borrows: rejected', () =>
{
    const dead = (what: string) => new RegExp(`borrows 'a', which was ${what}`);

    for (const [what, body, message] of [
        ['a move while borrowed', 'let a = new Vec(); let r = borrow readonly a; eat(a); return r.x;', dead('moved')],
        ['a drop while borrowed', 'let a = new Vec(); let r = borrow readonly a; drop a; return r.x;', dead('moved')],
        ['a write while borrowed readonly', 'let a = new Vec(); let r = borrow readonly a; a.x = n; return r.x;', dead('changed')],
        ['a new value while borrowed', 'let a = new Vec(); let r = borrow readonly a; a = new Vec(); return r.x;', dead('changed')],
        ['a read while borrowed exclusively', 'let a = new Vec(); let r = borrow a; let k = a.x; return r.x + k;', dead('read')],
        ['a second exclusive borrow', 'let a = new Vec(); let r = borrow a; let s = borrow a; return r.x + s.x;', dead('borrowed again')],
        ['an exclusive borrow of a readonly borrowed value', 'let a = new Vec(); let r = borrow readonly a; bump(borrow a); return r.x;', dead('borrowed again')],
        ['a borrow that outlives its owner', 'let o = new Vec(); let r = borrow readonly o; if (n > (0 as i32)) { let a = new Vec(); r = borrow readonly a; } return r.x;', dead('released at the end of its scope')],
        ['a change in an earlier loop iteration', 'let a = new Vec(); let r = borrow readonly a; let i: i32 = 0 as i32; while (i < n) { i = i + r.x; a.x = i; } return i;', dead('changed')],
        ['a change in one branch', 'let a = new Vec(); let r = borrow readonly a; if (n > (0 as i32)) { a.x = n; } return r.x;', dead('changed')],
        ['an exclusive and a readonly argument of one value', 'let a = new Vec(); return two(borrow a, borrow readonly a);', /another one of the same call/],
        ['a move of a value borrowed by the same call', 'let a = new Vec(); return both(borrow readonly a, move a);', /./],
        ['a write through a readonly borrow', 'let a = new Vec(); let r = borrow readonly a; r.x = n; return n;', /Cannot write through the readonly borrow 'r'/],
        ['`move` of a reference', 'let a = new Vec(); let r = borrow a; let b = move r; return n;', /Cannot move out of a borrow/],
        ['a reference where the value is taken', 'let a = new Vec(); let r = borrow a; return eat(r);', /takes ownership|Cannot move out/],
        ['`drop` of a reference', 'let a = new Vec(); let r = borrow a; drop r; return n;', /Cannot move out of a borrow/],
        ['a use of an exclusive reference after handing it on', 'let a = new Vec(); let r = borrow a; let s = r; return r.x + s.x;', /Use of moved value 'r'/],
        ['a readonly borrow for an exclusive parameter', 'let a = new Vec(); bump(borrow readonly a); return n;', /needs an exclusive borrow/],
        ['an owner where a borrow is wanted', 'let a = new Vec(); return peek(a);', /pass 'borrow a'/],
        ['a borrow given to a non-owned function', 'let a = new Vec(); return plain(borrow a);', /only be passed to an owned function/],
        ['a borrow stored in an array', 'let a = new Vec(); let l = [borrow a]; return n;', /cannot be stored or returned yet/],
        ['a borrow stored in an object', 'let a = new Vec(); let o = { v: borrow a }; return n;', /cannot be stored or returned yet/],
    ] as const)
        it(`rejects ${what}`, () => rejects(owned(body), message));

    for (const [what, fn, message] of [
        ['returning a borrow parameter', 'owned function f(v: borrow Vec): Vec { return v; }', /Returning a borrow needs a 'borrow' return type/],
        ['moving a borrow parameter', 'owned function f(v: borrow Vec): i32 { return eat(v); }', /takes ownership|Cannot move out/],
        ['keeping a borrow parameter in a closure', 'owned function f(v: borrow Vec): i32 { let g = (): i32 => v.x; return g(); }', /'v' is borrowed: it cannot be kept/],
    ] as const)
        it(`rejects ${what}`, () => rejects(`${prelude}${fn}\n${main}`, message));
});

describe('borrows, native run', { skip: !hasToolchain }, () =>
{
    it('mutates through exclusive borrows', () =>
    {
        const result = build(`${prelude}owned function f(n: i32): i32
{
    let a = new Vec();
    a.x = n;
    bump(borrow a);
    let r = borrow a;
    bump(r);
    r.y = 1 as i32;
    return peek(borrow readonly a) + a.y;
}
function main(): i32 { let i: i32 = 0 as i32; while (i < (1000 as i32)) { f(i); i = i + (1 as i32); } return f(4 as i32); }
`, '-t', process.arch === 'arm64' ? 'arm64' : 'x64');
        assert.ok(result.ok, result.output);
        assert.equal(spawnSync(result.out).status, 7);
    });
});
