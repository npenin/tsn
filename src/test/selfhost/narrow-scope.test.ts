import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('short-circuit narrowing scope', () =>
{
    it('keeps enterScope/exitScope paired when the right operand node is replaced', () =>
    {
        const dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-narrow-scope-'));
        try
        {
            const file = path.join(dir, 'm.tsn');
            fs.writeFileSync(file, `function isObj(a: unknown): boolean
{
    return typeof a === 'object' && a !== null && 'kind' in a;
}
export function main(): i32
{
    return 0 as i32;
}`);
            const res = spawnSync(process.execPath, [path.join(repoRoot, 'dist/cli.js'), file, '-o', path.join(dir, 'o.ll'), '-c', path.join(repoRoot, 'compiler.config.json')], { cwd: dir, encoding: 'utf8' });
            // later phases may still reject `unknown`; this test is only about the scope crash
            assert.doesNotMatch(res.stdout + res.stderr, /Exiting scope that is not the current scope/);
        }
        finally
        {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
});
