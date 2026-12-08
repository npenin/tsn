/**
 * A module that fails to compile stops the build, even when the entry module itself compiles (here only a type is imported from it,
 * so nothing waits for its result).
 * Run with: pnpm build && node --enable-source-maps --test dist/test/failed-import.test.js
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

describe('an imported module that fails', () =>
{
    it('is reported by name and fails the build', () =>
    {
        const root = process.cwd();
        const directory = mkdtempSync(join(root, 'tmp-selfhost-run-'));
        try
        {
            writeFileSync(join(directory, 'main.tsn'), `import type { Shape } from './broken.js';\nexport function main(): i32 { return 0 as i32; }\n`);
            writeFileSync(join(directory, 'broken.ts'), `export interface Shape { size: number; }\nexport function one(): number { return missing.thing; }\n`);
            const build = spawnSync(process.execPath, [join(root, 'dist/cli.js'), join(directory, 'main.tsn'), '-c', join(root, 'compiler.config.json'), '-o', join(directory, 'out.ll')], { encoding: 'utf8' });
            assert.notEqual(build.status, 0, build.stdout);
            assert.match(build.stderr, /broken\.ts/);
        }
        finally
        {
            rmSync(directory, { recursive: true, force: true });
        }
    });
});
