/**
 * Scope-end drops (OwnershipExtension, stage 2).
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-drop.test.js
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

let dir: string;
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-ownership-drop-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const prelude = `native class Vec { x: i32; y: i32; }
function keep(v: Vec): i32 { return v.x; }
`;
const main = 'function main(): i32 { return 0 as i32; }\n';

/** the IR of `f` */
function compile(body: string, header = 'owned function f(n: i32): i32'): string
{
    const input = path.join(dir, 'input.tsn');
    const out = path.join(dir, 'out.ll');
    fs.writeFileSync(input, `${prelude}${header}\n{\n${body}\n}\n${main}`);
    fs.rmSync(out, { force: true });
    const result = spawnSync(process.execPath, [cli, input, '-o', out, '-e', ownershipExtension], { encoding: 'utf8', cwd: repoRoot });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const ir = /define [^\n]*@f\([\s\S]*?\n}/.exec(fs.readFileSync(out, 'utf8'))?.[0];
    assert.ok(ir, 'no @f in the output');
    return ir;
}

const frees = (ir: string) => ir.match(/call void @free\(/g)?.length ?? 0;

describe('scope-end drops', () =>
{
    it('frees a local before the return, after the return value is read', () =>
    {
        const ir = compile('let a = new Vec(); a.x = n; return a.x;');
        assert.equal(frees(ir), 1, ir);
        assert.match(ir, /load i32, i32\*[\s\S]*call void @free[\s\S]*ret i32/);
    });

    it('frees on an early return and on the normal one', () =>
    {
        const ir = compile('let a = new Vec(); if (n > (0 as i32)) { return a.x; } return a.y;');
        assert.equal(frees(ir), 2, ir);
    });

    it('does not free a local declared after the return that is taken', () =>
    {
        const ir = compile('if (n > (0 as i32)) { return n; } let a = new Vec(); return a.x;');
        assert.equal(frees(ir), 1, ir);
    });

    it('frees at the end of an inner block', () =>
    {
        const ir = compile('if (n > (0 as i32)) { let b = new Vec(); b.x = n; } return n;');
        assert.equal(frees(ir), 1, ir);
        assert.match(ir, /call void @free[^\n]*\n\s*br label %endif/);
    });

    it('frees on break, continue and the end of the loop body', () =>
    {
        const ir = compile(`let i: i32 = 0 as i32;
while (i < n) { let a = new Vec(); i = i + (1 as i32); if (i > (3 as i32)) { break; } if (i > (1 as i32)) { continue; } a.x = i; }
return i;`);
        assert.equal(frees(ir), 3, ir);
    });

    it('frees the loop body locals on `continue` inside a `switch`, not on its `break`', () =>
    {
        const ir = compile(`let i: i32 = 0 as i32;
while (i < n) { let a = new Vec(); i = i + (1 as i32); a.x = i; switch (i) { case 1: continue; default: break; } }
return i;`);
        // the `continue` and the end of the body
        assert.equal(frees(ir), 2, ir);
    });

    it('does not free an outer local on break', () =>
    {
        const ir = compile('let a = new Vec(); while (true) { break; } return a.x;');
        assert.equal(frees(ir), 1, ir);
    });

    for (const [what, body] of [
        ['is cloned', 'let a = new Vec(); let b = clone a; return b.x;'],
        ['is captured by a closure', 'let a = new Vec(); let g = (): i32 => a.x; return g();'],
    ] as const)
        it(`leaves alone a local that ${what}`, () => assert.equal(frees(compile(body)), 0));

    it('frees nothing outside an owned scope', () =>
    {
        assert.equal(frees(compile('let a = new Vec(); return a.x;', 'function f(n: i32): i32')), 0);
    });

    it('runs natively', { skip: spawnSync('llc', ['--version']).status !== 0 || spawnSync('clang', ['--version']).status !== 0 }, () =>
    {
        const input = path.join(dir, 'run.tsn');
        fs.writeFileSync(input, `${prelude}owned function f(n: i32): i32 { let a = new Vec(); a.x = n; return a.x; }
function main(): i32 { let i: i32 = 0 as i32; while (i < (1000 as i32)) { f(i); i = i + (1 as i32); } return f(7 as i32); }\n`);
        const exe = path.join(dir, 'run.bin');
        const built = spawnSync(process.execPath, [cli, input, '-t', process.arch === 'arm64' ? 'arm64' : 'x64', '-o', exe, '-e', ownershipExtension], { encoding: 'utf8', cwd: repoRoot });
        assert.equal(built.status, 0, built.stdout + built.stderr);
        assert.equal(spawnSync(exe).status, 7);
    });
});
