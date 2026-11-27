/**
 * Moves and `copy` classes (OwnershipExtension, stage 3).
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-move.test.js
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
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-ownership-move-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const prelude = `native class Vec { x: i32; y: i32; }
copy native class Point { x: i32; y: i32; }
function keep(v: Vec): i32 { return v.x; }
function use(p: Point): i32 { p.x = 100 as i32; return p.x; }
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

const owned = (body: string) => `${prelude}owned function f(n: i32): i32\n{\n${body}\n}\n`;

/** the IR of `f` */
function compile(body: string): string
{
    const result = build(owned(body) + main);
    assert.ok(result.ok, result.output);
    const ir = /define [^\n]*@f\([\s\S]*?\n}/.exec(fs.readFileSync(result.out, 'utf8'))?.[0];
    assert.ok(ir, 'no @f in the output');
    return ir;
}

function rejects(body: string, message: RegExp): void
{
    const result = build(owned(body) + main);
    assert.ok(!result.ok, 'expected a compile error');
    assert.match(result.output, message);
}

const count = (ir: string, pattern: RegExp) => ir.match(pattern)?.length ?? 0;
const frees = (ir: string) => count(ir, /call void @free\(/g);
const allocations = (ir: string) => count(ir, /call i8\* @calloc\(/g);
const nulls = (ir: string) => count(ir, /store %class\.\w+\* null,/g);

describe('moves', () =>
{
    const used = /Use of moved value 'a'/;

    for (const [what, body] of [
        ['`move`', 'let a = new Vec(); let b = move a; return a.x;'],
        ['a bare `let`', 'let a = new Vec(); let b = a; return a.x;'],
        ['an argument', 'let a = new Vec(); keep(a); return a.x;'],
        ['a second argument use', 'let a = new Vec(); keep(a); return keep(a);'],
        ['a field write', 'let a = new Vec(); let b = a; a.x = n; return b.x;'],
        ['one branch of an `if`', 'let a = new Vec(); if (n > (0 as i32)) { keep(a); } return a.x;'],
        ['an earlier loop iteration', 'let a = new Vec(); let i: i32 = 0 as i32; while (i < n) { keep(a); i = i + (1 as i32); } return i;'],
        ['an array literal', 'let a = new Vec(); let l = [a]; return a.x;'],
        ['an object literal', 'let a = new Vec(); let o = { v: a }; return a.x;'],
        ['a `drop`', 'let a = new Vec(); drop a; return a.x;'],
        ['a `break` out of a loop', 'let a = new Vec(); while (true) { keep(a); break; } return a.x;'],
        ['a `switch` case', 'let a = new Vec(); switch (n) { case 1: keep(a); break; default: break; } return a.x;'],
    ] as const)
        it(`rejects a use after ${what}`, () => rejects(body, used));

    it('names the line of the move', () => rejects('let a = new Vec();\nlet b = a;\nreturn a.x;', /moved at line \d+/));

    for (const [what, body] of [
        ['a move in a branch that returns', 'let a = new Vec(); if (n > (0 as i32)) { return keep(a); } return a.x;'],
        ['a move in each of two branches', 'let a = new Vec(); if (n > (0 as i32)) { return keep(a); } else { return keep(a); }'],
        ['a new value assigned after a move', 'let a = new Vec(); keep(a); a = new Vec(); return a.x;'],
        ['a local declared inside the loop', 'let i: i32 = 0 as i32; while (i < n) { let a = new Vec(); keep(a); i = i + (1 as i32); } return i;'],
        ['a comparison', 'let a = new Vec(); let b = new Vec(); if (a === b) { return a.x; } return b.x;'],
    ] as const)
        it(`accepts ${what}`, () => { compile(body); });

    it('hands the release to the new owner', () =>
    {
        const ir = compile('let a = new Vec(); let b = move a; return b.x;');
        assert.equal(nulls(ir), 1, ir);
        assert.equal(frees(ir), 2, ir);
    });

    it('empties the slot of a conditionally moved local', () =>
    {
        const ir = compile('let a = new Vec(); if (n > (0 as i32)) { let b = a; b.x = n; } return n;');
        assert.match(ir, /store %class\.Vec\* null[\s\S]*call void @free[\s\S]*br label %endif/, ir);
    });

    it('releases the previous value on assignment', () =>
    {
        const ir = compile('let a = new Vec(); a = new Vec(); return a.x;');
        assert.equal(frees(ir), 2, ir);
    });

    it('releases early on `drop`', () =>
    {
        const ir = compile('let a = new Vec(); drop a; return n;');
        assert.match(ir, /call void @free[\s\S]*store %class\.Vec\* null/, ir);
    });

    it('rejects `drop` used as a value', () => rejects('let a = new Vec(); let b = drop a; return n;', /statement of its own/));
});

describe('copy classes', () =>
{
    it('duplicates on a bare use and keeps the source', () =>
    {
        const ir = compile('let a = new Point(); let b = a; b.x = n; return a.x + b.x;');
        assert.equal(allocations(ir), 2, ir);
        assert.equal(frees(ir), 2, ir);
        assert.equal(nulls(ir), 0, ir);
    });

    it('duplicates on `move` too, and for an argument', () =>
    {
        const ir = compile('let a = new Point(); let b = move a; use(a); return a.x;');
        assert.equal(allocations(ir), 3, ir);
    });

    for (const [what, source, message] of [
        ['a non-native class', 'copy class A { public x: i32; }', /requires a native class/],
        ['a reference field', 'native class B { x: i32; }\ncopy native class A { b: B; }', /not a copy type/],
        ['a drop() method', 'copy native class A { x: i32; drop(): void { } }', /cannot define drop/],
    ] as const)
        it(`rejects ${what}`, () =>
        {
            const result = build(`${source}\n${main}`);
            assert.ok(!result.ok, 'expected a compile error');
            assert.match(result.output, message);
        });

    it('accepts scalar and ptr fields', () =>
    {
        const result = build(`copy native class A { x: i32; p: ptr; }\n${main}`);
        assert.ok(result.ok, result.output);
    });
});

describe('moves and copies, native run', { skip: !hasToolchain }, () =>
{
    it('keeps copies independent and never frees twice', () =>
    {
        const result = build(`${prelude}owned function f(n: i32): i32
{
    let a = new Point();
    a.x = n;
    let b = a;
    b.x = 50 as i32;
    use(a);
    let v = new Vec();
    v.x = a.x;
    if (n > (3 as i32)) { let w = v; w.y = 1 as i32; }
    let u = new Vec();
    u = new Vec();
    u.x = 1 as i32;
    drop u;
    return a.x;
}
function main(): i32 { let i: i32 = 0 as i32; while (i < (1000 as i32)) { f(i); i = i + (1 as i32); } return f(7 as i32); }
`, '-t', process.arch === 'arm64' ? 'arm64' : 'x64');
        assert.ok(result.ok, result.output);
        assert.equal(spawnSync(result.out).status, 7);
    });
});
