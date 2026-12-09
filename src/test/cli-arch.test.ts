import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('--arch', () =>
{
    const compile = (...flags: string[]) =>
    {
        const directory = mkdtempSync(join(repositoryRoot, 'tmp-cli-arch-'));
        const source = join(directory, 'main.tsn');
        const output = join(directory, 'out.wasm');
        writeFileSync(source, 'export function main(): i32\n{\n    return 42 as i32;\n}\n');
        const result = spawnSync(process.execPath, [join(repositoryRoot, 'dist/cli.js'), source, ...flags, '-o', output], { cwd: repositoryRoot, encoding: 'utf8' });
        return { result, output, clean: () => rmSync(directory, { recursive: true, force: true }) };
    };

    it('any builds WebAssembly with the LLVM backend', async () =>
    {
        const { result, output, clean } = compile('--arch', 'any');
        try
        {
            assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
            // (typed loosely: the DOM library, which declares `WebAssembly`, is not loaded)
            const wasm = (globalThis as any).WebAssembly;
            const { instance } = await wasm.instantiate(readFileSync(output), {});
            assert.equal(instance.exports.main(0, 0n), 42);
        }
        finally
        {
            clean();
        }
    });

    for (const [name, flags, message] of [
        ['javascript has no architecture but any', ['-t', 'compiler/javascript', '--arch', 'x64'], /only supports --arch any/],
        ['WebAssembly cannot be run', ['--arch', 'any', '-r'], /cannot run WebAssembly/],
        ['an architecture is not a target', ['-t', 'x64'], /Unknown target: x64/],
    ] as const)
        it(name, () =>
        {
            const { result, clean } = compile(...flags);
            clean();
            assert.equal(result.status, 1);
            assert.match(result.stderr, message);
        });
});
