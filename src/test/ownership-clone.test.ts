/**
 * `clone` (OwnershipExtension, stage 5d).
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-clone.test.js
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
const hasToolchain = spawnSync('llc', ['--version']).status === 0 && spawnSync('clang', ['--version']).status === 0;

let dir: string;
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-ownership-clone-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const prelude = `import { puts } from 'std:libc';
native class V { n: i32; }
owned native class Leaf { n: i32; constructor(n: i32) { this.n = n; } }
owned native class Pair
{
    left: Leaf;
    right: Leaf;
    n: i32;
    constructor(left: Leaf) { this.left = left; this.n = 1 as i32; }
}
owned native class File
{
    id: i32;
    constructor(id: i32) { this.id = id; }
    public drop(): void { puts("drop"); }
    public clone(): File { puts("clone"); return new File(this.id + (1 as i32)); }
}
owned native class Folder { file: File; constructor(file: File) { this.file = file; } }
owned native class Socket { n: i32; public drop(): void { } }
owned native class Holder { socket: Socket; }
function plain(v: V): i32 { return v.n; }
`;

function build(source: string, ...args: string[]): { ok: boolean, output: string, out: string }
{
    const input = path.join(dir, 'input.tsn');
    const out = path.join(dir, 'out');
    fs.writeFileSync(input, source);
    fs.rmSync(out, { force: true });
    const result = spawnSync(process.execPath, [cli, input, '-o', out, ...args], { encoding: 'utf8', cwd: repoRoot });
    return { ok: result.status === 0, output: (result.stdout ?? '') + (result.stderr ?? ''), out };
}

const owned = (body: string) => `${prelude}owned function f(n: i32): i32\n{\n${body}\n}\nowned function main(): i32 { return 0 as i32; }\n`;

describe('clone: checks', () =>
{
    for (const [what, body] of [
        ['the original usable afterwards', 'let a = new V(); let b = clone a; return a.n + b.n;'],
        ['a clone through a readonly borrow, and of an owned field', 'let p = new Pair(new Leaf(n)); let r = borrow readonly p; let q = clone r; let l = clone p.left; return q.n + l.n;'],
        ['a number, which is not cloned', 'let a: i32 = n; let b = clone a; return b;'],
    ] as const)
        it(`accepts ${what}`, () =>
        {
            const result = build(owned(body));
            assert.ok(result.ok, result.output);
        });

    for (const [what, body, message] of [
        ['a class with drop() and no clone()', 'let s = new Socket(); let t = clone s; return n;', /Cannot clone a 'Socket': it has drop\(\)/],
        ['a class owning one that cannot be cloned', 'let h = new Holder(); let t = clone h; return n;', /Cannot clone a 'Holder'/],
        ['a moved value', 'let a = new Pair(new Leaf(n)); let b = move a; let c = clone a; return n;', /moved value 'a'/],
        ['a destructible clone nobody holds', 'let a = new Leaf(n); let p = new Pair(a); clone p; return n;', /bind this one to a local first/],
        ['a clone given to a function that is not owned', 'let v = new V(); return plain(clone v);', /'plain' is not owned/],
    ] as const)
        it(`rejects ${what}`, () =>
        {
            const result = build(owned(body));
            assert.ok(!result.ok, 'expected a compile error');
            assert.match(result.output, message);
        });
});

describe('clone: native run', { skip: !hasToolchain }, () =>
{
    function run(body: string): { status: number | null, lines: string }
    {
        const result = build(`${prelude}owned function main(): i32\n{\n${body}\n}\n`, '--arch', process.arch === 'arm64' ? 'arm64' : 'x64');
        assert.ok(result.ok, result.output);
        const executed = spawnSync(result.out, { encoding: 'utf8' });
        return { status: executed.status, lines: executed.stdout.trim().replaceAll('\n', ' ') };
    }

    it('copies a plain instance', () =>
        assert.equal(run('let a = new V(); a.n = 3 as i32; let b = clone a; b.n = 10 as i32; return a.n + b.n;').status, 13));

    it('copies owned fields too, and leaves a null one null', () =>
        assert.equal(run('let a = new Pair(new Leaf(3 as i32)); let b = clone a; b.left.n = 10 as i32; return a.left.n + b.left.n + b.n;').status, 14));

    it('uses clone() and destroys both instances', () =>
        assert.deepEqual(run('let a = new File(1 as i32); let b = clone a; return b.id;'), { status: 2, lines: 'clone drop drop' }));

    it('uses the clone() of an owned field', () =>
        assert.deepEqual(run('let a = new Folder(new File(4 as i32)); let b = clone a; return b.file.id;'), { status: 5, lines: 'clone drop drop' }));

    it('does not crash over many rounds', () =>
        assert.equal(run('let i: i32 = 0 as i32; while (i < (2000 as i32)) { let a = new Pair(new Leaf(i)); let b = clone a; i = i + (1 as i32); } return 0 as i32;').status, 0));
});
