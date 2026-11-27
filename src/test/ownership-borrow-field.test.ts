/**
 * Borrows stored in fields (OwnershipExtension, stage 4c).
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-borrow-field.test.js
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
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-ownership-field-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const prelude = `native class Vec { x: i32; y: i32; }
owned native class View { src: borrow readonly Vec; constructor(s: borrow readonly Vec) { this.src = s; } }
owned native class Cursor { target: borrow Vec; constructor(t: borrow Vec) { this.target = t; } }
owned function eat(v: Vec): i32 { return v.x; }
owned function eatView(v: View): i32 { return 1 as i32; }
owned function show(w: borrow readonly View): i32 { return w.src.x; }
owned function source(w: borrow readonly View): borrow(w) readonly Vec { return w.src; }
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
const view = 'let v = new Vec(); let w = new View(borrow readonly v); ';

describe('borrow fields: accepted', () =>
{
    for (const [what, body] of [
        ['reading through the field', view + 'return w.src.x + v.x;'],
        ['a change of the owner after the last use of the value', view + 'let k = w.src.x; v.x = n; return k;'],
        ['a write through an exclusive field', 'let v = new Vec(); let c = new Cursor(borrow v); c.target.x = n; return v.x;'],
        ['moving the value between locals', view + 'let z = w; return z.src.x;'],
        ['lending the value', view + 'return show(borrow readonly w);'],
        ['a borrow returned from the field', view + 'let r = source(borrow readonly w); return r.x;'],
        ['a new value assigned', view + 'let u = new Vec(); w = new View(borrow readonly u); v.x = n; return w.src.x;'],
    ] as const)
        it(what, () => { compile(owned(body)); });

    it('releases the value and what it borrows, once each', () =>
    {
        const ir = compile(owned(view + 'return w.src.x;'));
        assert.equal(frees(ir), 2, ir);
    });
});

describe('borrow fields: rejected', () =>
{
    const dead = (holder: string, what: string) => new RegExp(`'${holder}' borrows 'v', which was ${what}`);
    const held = /holds borrows/;

    for (const [what, body, message] of [
        ['a move of the owner while the value is used', view + 'let k = eat(v); return w.src.x + k;', dead('w', 'moved')],
        ['a drop of the owner', view + 'drop v; return w.src.x;', dead('w', 'moved')],
        ['a change of the owner', view + 'v.x = n; return w.src.x;', dead('w', 'changed')],
        ['an exclusive borrow of the owner', view + 'let r = borrow v; r.x = n; return w.src.x;', dead('w', 'borrowed again')],
        ['a read of an owner borrowed exclusively', 'let v = new Vec(); let c = new Cursor(borrow v); let k = v.x; return c.target.x + k;', dead('c', 'read')],
        ['a value outliving its owner', 'let o = new Vec(); let w = new View(borrow readonly o); if (n > (0 as i32)) { let v = new Vec(); w = new View(borrow readonly v); } return w.src.x;', dead('w', 'released at the end of its scope')],
        ['the dependency following a move', view + 'let z = w; v.x = n; return z.src.x;', dead('z', 'changed')],
        ['the dependency following a reference to the value', view + 'let r = borrow readonly w; v.x = n; return r.src.x;', /which was changed/],
        ['the dependency following a returned borrow', view + 'let r = source(borrow readonly w); v.x = n; return r.x;', dead('r', 'changed')],
        ['the dependency following a field read', view + 'let r = w.src; v.x = n; return r.x;', dead('r', 'changed')],
        ['a write through a readonly field', view + 'w.src.x = n; return n;', /readonly borrow field/],
        ['setting a borrow field outside the constructor', view + 'let u = new Vec(); w.src = borrow readonly u; return n;', /only set by the constructor/],
        ['an owner given without `borrow`', 'let v = new Vec(); let w = new View(v); return n;', /pass 'borrow v'/],
        ['passing the value by value', view + 'return eatView(w);', held],
        ['storing the value', view + 'let l = [w]; return n;', held],
        ['passing a new value directly', 'let v = new Vec(); return eatView(new View(borrow readonly v));', held],
    ] as const)
        it(`rejects ${what}`, () => rejects(owned(body), message));

    for (const [what, source, message] of [
        ['returning the value', 'owned function f(v: borrow readonly Vec): View { let w = new View(v); return w; }', held],
        ['keeping what a borrow parameter holds', 'owned function f(w: borrow readonly View): i32 { let l = [w.src]; return 0 as i32; }', /Cannot move out of a borrow/],
        ['a borrow field not set by the constructor', 'owned native class A { src: borrow readonly Vec; }', /must be set from a borrow parameter/],
        ['a borrow field set to a local', 'owned native class A { src: borrow readonly Vec; constructor(s: borrow readonly Vec) { let v = new Vec(); this.src = v; } }', /needs a borrow|would borrow the local/],
        ['a readonly parameter for an exclusive field', 'owned native class A { src: borrow Vec; constructor(s: borrow readonly Vec) { this.src = s; } }', /needs an exclusive borrow/],
        ['a borrow field in a non-native class', 'owned class A { public src: borrow readonly Vec; constructor(s: borrow readonly Vec) { this.src = s; } }', /requires a native class/],
    ] as const)
        it(`rejects ${what}`, () => rejects(`${prelude}${source}\n${main}`, message));
});

describe('borrow fields, native run', { skip: !hasToolchain }, () =>
{
    it('reads and writes through stored borrows', () =>
    {
        const result = build(`${prelude}owned function f(n: i32): i32
{
    let v = new Vec();
    let c = new Cursor(borrow v);
    c.target.x = n;
    c.target.y = 1 as i32;
    let w = new View(borrow readonly v);
    return w.src.x + show(borrow readonly w) - source(borrow readonly w).x + v.y + w.src.y + (1 as i32);
}
function main(): i32 { let i: i32 = 0 as i32; while (i < (1000 as i32)) { f(i); i = i + (1 as i32); } return f(4 as i32); }
`, '-t', process.arch === 'arm64' ? 'arm64' : 'x64');
        assert.ok(result.ok, result.output);
        assert.equal(spawnSync(result.out).status, 7);
    });
});
