import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function compiles(source: string): { status: number | null, output: string }
{
    const dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-selfhost-'));
    try
    {
        const file = path.join(dir, 'a.tsn');
        fs.writeFileSync(file, source);
        const r = spawnSync(process.execPath, ['dist/cli.js', file, '-o', path.join(dir, 'a.ll')], { cwd: repoRoot, encoding: 'utf8' });
        return { status: r.status, output: r.stdout + r.stderr };
    }
    finally
    {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

describe('type operand of `as`', () =>
{
    for (const type of ['A | B<A>', 'A & B<A>', 'A & (B<A>)'])
        it(`parses \`as ${type}\``, () =>
        {
            const r = compiles(`type A = { a: number };\ntype B<T> = { b: T };\nexport function main(): i32 {\n  const x = {} as ${type};\n  return 0 as i32;\n}\n`);
            // Later phases may still reject the object literal (rung 6); only the parse must succeed.
            assert.doesNotMatch(r.output, /No plugin handled|Expected|at phase parse/, r.output);
        });
});

describe('index signatures in type literals', () =>
{
    it('parses `{ kind?: string;[key: string]: unknown }`', () =>
    {
        const r = compiles(`type A = { kind?: string;[key: string]: unknown };\nexport function main(): i32 {\n  return 0 as i32;\n}\n`);
        assert.doesNotMatch(r.output, /No plugin handled|Expected|at phase parse/, r.output);
    });
});

describe('type predicates', () =>
{
    it('parses a contextual keyword as predicate subject', () =>
    {
        const r = compiles(`const g = (a: any) => 1;\ng((type): type is i32 => true);\nexport function main(): i32 {\n  return 0 as i32;\n}\n`);
        assert.doesNotMatch(r.output, /No plugin handled|Expected|at phase parse/, r.output);
    });
});
