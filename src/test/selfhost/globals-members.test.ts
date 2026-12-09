import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function run(source: string): string
{
    const dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-selfhost-'));
    try
    {
        const file = path.join(dir, 'a.tsn');
        fs.writeFileSync(file, source);
        const r = spawnSync(process.execPath, ['dist/cli.js', file, '-o', path.join(dir, 'a.ll')], { cwd: repoRoot, encoding: 'utf8' });
        return r.stdout + r.stderr;
    }
    finally
    {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

// Type inference only: emitting these needs the array/string/regex runtime (rung 3).
const inferenceErrors = /Not implemented|cannot infer the type of the receiver|could not determine type|Failed to find overload|cannot access/;

describe('member access type inference', () =>
{
    for (const body of [
        'const n = "abc".length;',
        'const i = "abc".indexOf("b");',
        'const b = /a/.test("a");',
        'const k = Object.keys({});',
    ])
        it(body, () => assert.doesNotMatch(run(`export function main(): i32 {\n${body}\nreturn 0 as i32;\n}\n`), inferenceErrors));

    it('a string parameter with a default value type-checks', () =>
        assert.doesNotMatch(run('export function f(s: string = "a"): i32 { return 0 as i32; }'), inferenceErrors));
});
