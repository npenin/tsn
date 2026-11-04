/**
 * `native` class modifier (NativeClassExtension)
 *
 * Drives the CLI as a subprocess so the test doesn't depend on in-process loader wiring.
 * Run with: pnpm build && node --enable-source-maps --test dist/test/native-class.test.js
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, '../cli.js');
const nativeExtension = path.resolve(here, '../extensions/native-class.js');

let dir: string;
before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-class-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

function compile(source: string, withNative: boolean): { ok: boolean, output: string, ir: string }
{
    const input = path.join(dir, 'input.ts');
    const out = path.join(dir, 'out.ll');
    fs.writeFileSync(input, source);
    fs.rmSync(out, { force: true });
    const args = [cli, input, '-o', out, ...(withNative ? ['-e', nativeExtension] : [])];
    const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
    return {
        ok: result.status === 0,
        output: (result.stdout ?? '') + (result.stderr ?? ''),
        ir: fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '',
    };
}

const vec = (body: string) => `
native class Vec {
    public x: u32
    constructor(a: u32) { }
    ${body}
}
function main(): u32 { return 1; }
`;

describe('native class modifier', () =>
{
    it('compiles a native class when the extension is loaded', () =>
    {
        const r = compile(vec('public one(): u32 { return 1; }'), true);
        assert.ok(r.ok, r.output);
        assert.match(r.ir, /Vec\.constructor/);
        assert.match(r.ir, /@Vec\.one/);
    });

    it('is not recognised without the extension (core is unaffected)', () =>
    {
        assert.equal(compile(vec(''), false).ok, false);
    });

    it('does not change plain classes, with or without the extension', () =>
    {
        const plain = `class Vec { public x: u32\n constructor(a: u32) { } }\nfunction main(): u32 { return 1; }\n`;
        const without = compile(plain, false);
        const withExt = compile(plain, true);
        assert.ok(without.ok, without.output);
        assert.ok(withExt.ok, withExt.output);
        assert.equal(withExt.ir, without.ir);
    });

    it('accepts `native` as an identifier', () =>
    {
        const r = compile('function main(): u32 { const native: u32 = 1; return native; }\n', true);
        assert.ok(r.ok, r.output);
    });

    it('rejects access to a member the native class does not declare (no expando)', () =>
    {
        const r = compile(vec('public bad(): u32 { return this.z; }'), true);
        assert.equal(r.ok, false);
        assert.match(r.output, /fixed layout/);
    });

    it('rejects extending another class and static properties', () =>
    {
        assert.equal(compile(`class A { }\nnative class B extends A { public x: u32 }\nfunction main(): u32 { return 1; }\n`, true).ok, false);
        assert.equal(compile(`native class B { static y: u32 }\nfunction main(): u32 { return 1; }\n`, true).ok, false);
    });
});
