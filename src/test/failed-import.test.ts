/**
 * A module of the program that fails to compile is named and stops the build; a module only a type is imported from is not part of
 * the program and is not compiled.
 * Run with: pnpm build && node --enable-source-maps --test dist/test/failed-import.test.js
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** builds a program whose `main.tsn` starts with `importLine`, next to a module whose function does not compile */
function buildWithBroken(importLine: string)
{
    const root = process.cwd();
    const directory = mkdtempSync(join(root, 'tmp-selfhost-run-'));
    try
    {
        writeFileSync(join(directory, 'main.tsn'), `${importLine}\nexport function main(): i32 { return 0 as i32; }\n`);
        writeFileSync(join(directory, 'broken.ts'), `export interface Shape { size: number; }\nexport function one(): number { return missing.thing; }\n`);
        return spawnSync(process.execPath, [join(root, 'dist/cli.js'), join(directory, 'main.tsn'), '-c', join(root, 'compiler.config.json'), '-o', join(directory, 'out.ll')], { encoding: 'utf8' });
    }
    finally
    {
        rmSync(directory, { recursive: true, force: true });
    }
}

describe('a module that does not compile', () =>
{
    it('is reported by name and fails the build when the program imports it', () =>
    {
        const build = buildWithBroken(`import { one } from './broken.js';`);
        assert.notEqual(build.status, 0, build.stdout);
        assert.match(build.stderr, /Failed to compile .*broken\.ts/);
    });

    it('is left alone when only a type is imported from it', () =>
    {
        const build = buildWithBroken(`import type { Shape } from './broken.js';`);
        assert.equal(build.status, 0, build.stderr);
    });
});
