import fs from 'node:fs';
import path from 'node:path';

/**
 * Where the runtime sources written in the dialect (`src/compiler/plugins/ecmascript-base/*.tsn`) live.
 * The compiler compiles them itself, so it must find them at run time. This module must stay free of `import.meta`
 * (the compiler is compiled natively too): Node entry points call `setRuntimeSourceDirectory` (`dist/cli.js` is found through `argv[1]`);
 * otherwise the directory is searched upward from the program path (`argv[0]`), then from the working directory.
 */
const marker = 'src/compiler/plugins/ecmascript-base/';
let directory: string | undefined;

export function setRuntimeSourceDirectory(value: string): void
{
    directory = value.endsWith('/') ? value : value + '/';
}

function search(start: string): string | undefined
{
    let current = path.resolve(start);
    for (let depth = 0; depth < 12; depth++)
    {
        const candidate = path.join(current, marker);
        if (fs.existsSync(candidate))
            return candidate;
        const parent = path.dirname(current);
        if (parent === current)
            return undefined;
        current = parent;
    }
    return undefined;
}

/** the runtime source directory, with a trailing `/` */
export function runtimeDirectory(): string
{
    if (directory === undefined)
    {
        // the native program (`argv[0]`), or the script a Node entry point runs (`argv[1]`, `dist/cli.js` sits next to `src/`)
        const program = process.argv[0];
        const script = process.argv[1];
        const found = (program ? search(path.dirname(program)) : undefined) ?? (script ? search(path.dirname(script)) : undefined) ?? search(process.cwd());
        if (found === undefined)
            throw new Error('Cannot locate the runtime sources (src/compiler/plugins/ecmascript-base/) from the program path or the working directory');
        directory = found;
    }
    return directory;
}

export function runtimeFile(name: string): string
{
    return runtimeDirectory() + name;
}

/** `file://` URL of a runtime source (what `import.meta.resolve` used to return) */
export function runtimeUrl(name: string): string
{
    return 'file://' + runtimeFile(name);
}

/** `file:///a/b%20c` to `/a/b c` (what `node:url` `fileURLToPath` does for POSIX paths; ASCII escapes only) */
export function fileUrlToPath(url: string): string
{
    let rest = url.startsWith('file://') ? url.substring(7) : url;
    let out = '';
    for (let i = 0; i < rest.length; i++)
    {
        const ch = rest[i]!;
        if (ch === '%' && i + 2 < rest.length && /^[0-9a-fA-F]{2}$/.test(rest.substring(i + 1, i + 3)))
        {
            out += String.fromCharCode(parseInt(rest.substring(i + 1, i + 3), 16));
            i += 2;
        }
        else
            out += ch;
    }
    return out;
}

/**
 * Is this module part of the runtime? The runtime is the dialect files of that directory and `string.ts`; the other `.ts` files there
 * (`string.operators.ts`, ..) are the compiler's own code, compiled like any program when the compiler compiles itself.
 */
export function isRuntimeSource(file: string): boolean
{
    return file.includes('/ecmascript-base/') && (file.endsWith('.tsn') || file.endsWith('/ecmascript-base/string.ts'));
}
