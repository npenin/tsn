/**
 * Object files of the runtime modules, kept across builds: their IR is the same for most programs.
 * The key is everything that decides the output (compiler binary, command, input), so an entry is never stale
 * and nothing has to be invalidated. A cache that cannot be read or written only costs the time it would have saved.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// (`dist/shared` and `src/shared` are the same distance from the package root)
const defaultDirectory = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'build', 'object-cache');

/** which binary `tool` runs: an upgrade changes its path, size or date */
function toolIdentity(tool: string): string | undefined
{
    for (const directory of (process.env['PATH'] ?? '').split(path.delimiter))
    {
        try
        {
            const binary = fs.realpathSync(path.join(directory, tool));
            const stat = fs.statSync(binary);
            if (stat.isFile())
                return `${binary} ${stat.size} ${stat.mtimeMs}`;
        }
        catch
        {
            // not in this directory
        }
    }
    return undefined;
}

export interface CachedCompilation
{
    /** the program that compiles, looked up in PATH */
    tool: string;
    /** the options that change the output (no file paths of this build) */
    options: string;
    /** every file whose content decides the output */
    inputs: string[];
    output: string;
    compile: () => Promise<unknown>;
    directory?: string;
}

/** writes `output`, from the cache when the same compilation was already done; returns whether it was */
export async function compileCached(cache: CachedCompilation): Promise<boolean>
{
    const identity = toolIdentity(cache.tool);
    if (!identity)
    {
        await cache.compile();
        return false;
    }

    const hash = createHash('sha256');
    for (const part of [identity, cache.options, process.env['MACOSX_DEPLOYMENT_TARGET'] ?? '', process.env['SDKROOT'] ?? '', ...cache.inputs.map(input => fs.readFileSync(input))])
    {
        // the length keeps two parts from running into each other
        hash.update(`${part.length}:`);
        hash.update(part);
    }
    const directory = cache.directory === undefined ? defaultDirectory : cache.directory;
    const entry = path.join(directory, `${hash.digest('hex')}.o`);

    try
    {
        fs.copyFileSync(entry, cache.output);
        return true;
    }
    catch
    {
        // not cached yet
    }

    await cache.compile();
    try
    {
        // written aside and moved into place: several compilations may run at once
        fs.mkdirSync(directory, { recursive: true });
        const partial = `${entry}.${process.pid}`;
        fs.copyFileSync(cache.output, partial);
        fs.renameSync(partial, entry);
    }
    catch
    {
        // read-only installation, full disk, ...
    }
    return false;
}
