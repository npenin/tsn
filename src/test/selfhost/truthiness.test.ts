import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function compile(body: string): string
{
    const dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-selfhost-'));
    try
    {
        const file = path.join(dir, 'a.tsn');
        const out = path.join(dir, 'a.ll');
        fs.writeFileSync(file, `class K { v: i32 = 1; }\nexport function main(): i32 {\n${body}\n  return 0 as i32;\n}\n`);
        const r = spawnSync(process.execPath, ['dist/cli.js', file, '-o', out], { cwd: repoRoot, encoding: 'utf8' });
        assert.equal(r.status, 0, r.stdout + r.stderr);
        return fs.readFileSync(out, 'utf8');
    }
    finally
    {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

describe('truthiness', () =>
{
    it('`!b` on a boolean emits an xor', () =>
        assert.match(compile('const b: boolean = true; if (!b) { return 1 as i32; }'), /xor i1 %\d+, true/));

    it('`!n` on a number compares against 0.0', () =>
    {
        const ir = compile('const n: number = 1; if (!n) { return 1 as i32; }');
        assert.match(ir, /fcmp one double %\d+, 0\.0/);
        assert.match(ir, /xor i1/);
    });

    it('`!k` on a nullable class compares against null', () =>
        assert.match(compile('const k: K | undefined = new K(); if (!k) { return 1 as i32; }'), /icmp ne %class\.(?:K|JSObject)\* %\d+, null/));

    it('`if (n)` converts a number to i1 before branching', () =>
    {
        const ir = compile('const n: number = 1; if (n) { return 1 as i32; }');
        assert.match(ir, /fcmp one double/);
        assert.doesNotMatch(ir, /br i1 %2,/);
    });

    it('`while (n)` converts a number to i1 before branching', () =>
        assert.match(compile('const n: number = 1; while (n) { return 1 as i32; }'), /fcmp one double[\s\S]*br i1/));
});
