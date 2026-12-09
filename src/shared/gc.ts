/**
 * The garbage collector of native programs: bdwgc (the `vendor/bdwgc` submodule), built once per platform and cached.
 * It is built with a pointer mask, because our references carry a tag in their top 16 bits (`value.tsn`).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

// (`dist/shared` and `src/shared` are the same distance from the package root)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = path.join(root, 'vendor/bdwgc');

export interface CollectorFiles
{
    library: string;
    shim: string;
    include: string;
}

function run(command: string, args: string[]): void
{
    const result = spawnSync(command, args, { encoding: 'utf8' });
    if (result.status !== 0)
        throw new Error(`Building the garbage collector failed: ${command} ${args.join(' ')}\n${result.stderr || result.error?.message}\n(--no-gc builds without it: the program then never frees memory)`);
}

/** the library, building it on first use */
export function collectorFiles(arch: string = os.arch()): CollectorFiles
{
    const cache = path.join(root, 'build', `bdwgc-${os.platform()}-${arch}`);
    const files = { library: path.join(cache, 'libgc.a'), shim: path.join(root, 'src/native/gc-shim.c'), include: path.join(source, 'include') };
    if (fs.existsSync(files.library))
        return files;
    if (!fs.existsSync(path.join(source, 'CMakeLists.txt')))
        throw new Error('vendor/bdwgc is empty: run `git submodule update --init` (or pass --no-gc)');
    if (arch !== os.arch() && os.platform() !== 'darwin')
        throw new Error(`The garbage collector cannot be built for ${arch} on this machine (--no-gc builds without it)`);
    const crossOptions = arch !== os.arch() ? [`-DCMAKE_OSX_ARCHITECTURES=${arch === 'arm64' ? 'arm64' : 'x86_64'}`] : [];
    // built aside and moved into place: several compilations may start at once
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    const work = fs.mkdtempSync(`${cache}-`);
    try
    {
        run('cmake', ['-S', source, '-B', work, '-DCMAKE_BUILD_TYPE=Release', '-DBUILD_SHARED_LIBS=OFF', '-Denable_threads=OFF',
            '-Denable_docs=OFF', '-DCMAKE_C_FLAGS=-DPOINTER_MASK=0x0000FFFFFFFFFFFFULL', ...crossOptions]);
        run('cmake', ['--build', work, '--target', 'gc', '--parallel']);
        fs.mkdirSync(cache, { recursive: true });
        fs.renameSync(path.join(work, 'libgc.a'), files.library);
    }
    finally
    {
        fs.rmSync(work, { recursive: true, force: true });
    }
    return files;
}

/** points the allocations of a module at the collector */
export function useCollectorAllocator(llvm: string): string
{
    // (a line holding a string constant is data, whatever it says)
    return llvm.split('\n').map(line => line.includes(' c"') ? line : line.replace(/@(malloc|calloc|realloc|free|strdup)(?=\()/g, '@__tsn_$1')).join('\n');
}
