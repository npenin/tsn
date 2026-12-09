/**
 * What borrow and move errors say: the owners involved and the conflicting points (OwnershipExtension, stage 4e).
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-diagnostics.test.js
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

let dir: string;
before(() => { dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-ownership-diagnostics-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const prelude = `native class Vec { x: i32; }
owned function eat(v: Vec): i32 { return v.x; }
owned function bump(v: borrow Vec): void { v.x = 1 as i32; }
owned function two(a: borrow Vec, b: borrow readonly Vec): i32 { return a.x + b.x; }
`;
// the first line of a body is line 7
const owned = (body: string) => `${prelude}owned function f(n: i32): i32\n{\n${body}\n}\nfunction main(): i32 { return 0 as i32; }\n`;

function errors(source: string): string
{
    const input = path.join(dir, 'input.tsn');
    fs.writeFileSync(input, source);
    const result = spawnSync(process.execPath, [cli, input, '-o', path.join(dir, 'out.ll')], { encoding: 'utf8', cwd: repoRoot });
    assert.notEqual(result.status, 0, 'expected a compile error');
    return (result.stdout ?? '') + (result.stderr ?? '');
}

/** the lines appear one after the other */
function says(output: string, lines: string[]): void
{
    assert.ok(output.replace(/\n +/g, '\n').includes(lines.join('\n')), `expected:\n${lines.join('\n')}\n\ngot:\n${output}`);
}

describe('ownership diagnostics', () =>
{
    for (const [what, body, lines] of [
        ['where a reference was made, ended and used',
            'let a = new Vec();\nlet r = borrow readonly a;\neat(a);\nreturn r.x;',
            ["'r' borrows 'a', which was moved at line 9 while borrowed", "line 8:9: 'a' is borrowed readonly here, by 'r'", "line 9:5: 'a' is moved here", "'r' is used here:"]],
        ['the references a conflict went through',
            'let a = new Vec();\nlet q = borrow a;\nlet r = borrow readonly q;\nq.x = n;\nreturn r.x;',
            ["line 9:9: 'a' is borrowed readonly here, by 'r', from 'q'", "line 10:1: 'a' is changed here, through 'q'"]],
        ['the block an owner goes out of scope with',
            'let o = new Vec();\nlet r = borrow readonly o;\nif (n > (0 as i32))\n{\nlet a = new Vec();\nr = borrow readonly a;\n}\nreturn r.x;',
            ["line 12:5: 'a' is borrowed readonly here, by 'r'", "line 11:1: 'a' is declared here, and goes out of scope with its block"]],
        ['a move made by an earlier turn of a loop',
            'let a = new Vec();\nlet i: i32 = 0 as i32;\nwhile (i < n)\n{\ni = i + a.x;\neat(a);\n}\nreturn i;',
            ["line 12:5: 'a' is moved here, in an earlier iteration of the loop", "'a' is used here:"]],
        ['where an exclusive reference was handed on',
            'let a = new Vec();\nlet r = borrow a;\nlet s = r;\nreturn r.x + s.x;',
            ["line 9:9: 'r' is handed on to 's' (an exclusive borrow is not duplicated) here"]],
        ['the call two arguments conflict in',
            'let a = new Vec();\nreturn two(borrow a, borrow readonly a);',
            ["'a' is borrowed by this argument and read by another one of the same call to 'two'", "line 8:12: 'a' is borrowed here, by this argument"]],
    ] as const)
        it(`names ${what}`, () => says(errors(owned(body)), [...lines]));

    for (const [what, body, message] of [
        ['what a readonly reference borrows', 'let a = new Vec();\nlet r = borrow readonly a;\nbump(r);\nreturn n;', /needs an exclusive borrow, not a readonly one \('r' borrows 'a', since line 8\)/],
        ['what a written reference borrows', 'let a = new Vec();\nlet r = borrow readonly a;\nr.x = n;\nreturn n;', /Cannot write through the readonly borrow 'r' \('r' borrows 'a', since line 8\)/],
        ['the operator to change', 'let a = new Vec();\nbump(borrow readonly a);\nreturn n;', /write 'borrow' instead of 'borrow readonly'/],
        ['what a moved reference borrows', 'let a = new Vec();\nlet r = borrow a;\ndrop r;\nreturn n;', /Cannot move out of a borrow \('r'\) \('r' borrows 'a', since line 8\)/],
    ] as const)
        it(`names ${what}`, () => assert.match(errors(owned(body)), message));

    it('says a borrow parameter is one', () => assert.match(
        errors(`${prelude}owned function f(v: borrow readonly Vec): void { bump(v); }\nfunction main(): i32 { return 0 as i32; }\n`),
        /\('v' is a readonly borrow parameter\)/));
});
