/**
 * Code generation of `{ ... }` statement blocks.
 * Run with: pnpm build && node --enable-source-maps --test dist/test/nested-block.test.js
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
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-nested-block-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

function build(body: string, ...args: string[]): string
{
    const input = path.join(dir, 'input.tsn');
    const out = path.join(dir, 'out');
    fs.writeFileSync(input, `function main(): i32\n{\n${body}\n}\n`);
    fs.rmSync(out, { force: true });
    const result = spawnSync(process.execPath, [cli, input, '-o', out, ...args], { encoding: 'utf8', cwd: repoRoot });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return out;
}

/** the IR of `main` */
function compile(body: string): string
{
    const ir = /define [^\n]*@main\([\s\S]*?\n}/.exec(fs.readFileSync(build(body), 'utf8'))?.[0];
    assert.ok(ir, 'no @main in the output');
    return ir;
}

/** the constants stored by `main`, in order of appearance */
const stored = (ir: string) => [...ir.matchAll(/store i32 (\d+),/g)].map(match => Number(match[1]));

const set = (value: number) => `r = ${value} as i32;`;
const declare = 'let r: i32 = 0 as i32;';

describe('statement blocks', () =>
{
    const cases: [what: string, body: string, expected: number[]][] = [
        ['a bare block', `{ ${set(7)} }`, [0, 7]],
        ['doubly nested blocks, in order', `${set(1)} { ${set(2)} { ${set(3)} } ${set(4)} } ${set(5)}`, [0, 1, 2, 3, 4, 5]],
        ['a block in an `if` body, once', `if (r == (0 as i32)) { ${set(1)} { ${set(2)} } } else { { ${set(3)} } }`, [0, 1, 2, 3]],
        ['a block in a `while` body, once', `while (r < (1 as i32)) { { ${set(1)} } }`, [0, 1]],
        ['a block in a `for` body, once', `for (let i: i32 = 0 as i32; i < (1 as i32); i = i + (1 as i32)) { { ${set(1)} } }`, [0, 0, 1]],
        ['a block in a `switch` case', `switch (r) { case 0: { ${set(1)} } break; default: break; }`, [0, 1]],
    ];
    for (const [what, body, expected] of cases)
        it(`emits ${what}`, () =>
        {
            const ir = compile(`${declare}\n${body}\nreturn r;`);
            // `for` also stores its increment, which is not a constant
            assert.deepEqual(stored(ir), expected, ir);
        });

    it('resolves a shadowed variable inside the block, and the outer one after it', () =>
    {
        const ir = compile(`${declare} { let r: i32 = 3 as i32; ${set(4)} } ${set(5)} return r;`);
        const slot = (value: number) => new RegExp(`store i32 ${value}, i32\\* (%\\S+)`).exec(ir)?.[1];
        assert.equal(slot(4), slot(3), ir);
        assert.equal(slot(5), slot(0), ir);
        assert.notEqual(slot(3), slot(0), ir);
    });

    it('runs natively', { skip: !hasToolchain }, () =>
    {
        const executable = build(`${declare}
{ { ${set(7)} } }
{ let r: i32 = 100 as i32; r = r + (1 as i32); }
if (r == (7 as i32)) { { r = r + (1 as i32); } }
let i: i32 = 0 as i32;
while (i < (3 as i32)) { { r = r + (10 as i32); } { i = i + (1 as i32); } }
return r;`, '--arch', process.arch === 'arm64' ? 'arm64' : 'x64');
        assert.equal(spawnSync(executable).status, 38);
    });
});
