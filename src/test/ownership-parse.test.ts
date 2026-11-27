/**
 * `owned` scope modifier (OwnershipExtension, stage 1: syntax only)
 *
 * Drives the CLI as a subprocess, like native-class.test.ts.
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-parse.test.js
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

// inside the repository, so `compiler.config.json` resolves (see agent-guide/extensions-recipes.md, section 12)
let dir: string;
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-ownership-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

function compile(source: string, withOwnership: boolean): { ok: boolean, output: string, ir: string }
{
    const input = path.join(dir, 'input.tsn');
    const out = path.join(dir, 'out.ll');
    fs.writeFileSync(input, source);
    fs.rmSync(out, { force: true });
    const args = [cli, input, '-o', out, ...(withOwnership ? ['-e', ownershipExtension] : [])];
    const result = spawnSync(process.execPath, args, { encoding: 'utf8', cwd: repoRoot });
    return {
        ok: result.status === 0,
        output: (result.stdout ?? '') + (result.stderr ?? ''),
        ir: fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '',
    };
}

describe('owned scope modifier', () =>
{
    it('parses `owned function`', () =>
    {
        const r = compile(`owned function helper(): i32 { return 1 as i32; }\nfunction main(): i32 { return 0 as i32; }\n`, true);
        assert.ok(r.ok, r.output);
        assert.match(r.ir, /@helper/);
    });

    it('parses `owned class` and an `owned` method', () =>
    {
        const r = compile(`
owned class Box { public x: u32; constructor(a: u32) { } }
class Foo { public owned run(): u32 { return 1; } }
function main(): i32 { return 0 as i32; }
`, true);
        assert.ok(r.ok, r.output);
    });

    it('keeps `owned` usable as an identifier', () =>
    {
        const r = compile(`function main(): i32 { let owned: i32 = 1 as i32; return owned; }\n`, true);
        assert.ok(r.ok, r.output);
    });

    it('does not accept `owned function` when the extension is not loaded', () =>
    {
        const r = compile(`owned function helper(): i32 { return 1 as i32; }\nfunction main(): i32 { return 0 as i32; }\n`, false);
        assert.ok(!r.ok, 'expected a parse failure without the extension');
    });
});

describe('ownership operators', () =>
{
    const main = 'function main(): i32 { return 0 as i32; }\n';

    it('parses move, borrow, borrow readonly, clone and drop in an owned function', () =>
    {
        const r = compile(`owned function build(): i32
{
    let a: i32 = 1 as i32;
    let b = move a;
    let c = borrow b;
    let d = borrow readonly b;
    let e = clone b;
    drop e;
    return move b;
}
${main}`, true);
        assert.ok(r.ok, r.output);
        assert.match(r.ir, /@build/);
    });

    it('parses them in an owned method and in the methods of an owned class', () =>
    {
        const r = compile(`
owned class Box { public run(a: u32): u32 { return move a; } }
class Foo { public owned run(a: u32): u32 { return move a; } }
${main}`, true);
        assert.ok(r.ok, r.output);
    });

    it('keeps the words as identifiers outside owned scopes', () =>
    {
        const r = compile(`function main(): i32 { let move: i32 = 1 as i32; let drop: i32 = move; let borrow: i32 = drop; let clone: i32 = borrow; return clone; }\n`, true);
        assert.ok(r.ok, r.output);
    });

    it('keeps the words as identifiers inside owned scopes when no operand follows', () =>
    {
        const r = compile(`owned function f(): i32 { let move: i32 = 1 as i32; move = 2 as i32; return move; }\n${main}`, true);
        assert.ok(r.ok, r.output);
    });

    it('does not parse the operators after the owned scope ends', () =>
    {
        const r = compile(`owned function f(): i32 { return 0 as i32; }\nfunction g(a: i32): i32 { return move a; }\n${main}`, true);
        assert.ok(!r.ok, 'expected a parse failure outside the owned scope');
    });
});
