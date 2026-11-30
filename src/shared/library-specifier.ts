/**
 * The module paths that name a library instead of a source file:
 * - `lib:name`: an installed library;
 * - a path to a static library or object file (`.a`, `.o`);
 * - a path to the `Cargo.toml` of a Rust crate.
 * `?header=file.h` (how `with { header: .. }` is carried by the module path) may follow any of them.
 */
export interface LibrarySpecifier
{
    kind: 'system' | 'file' | 'cargo';
    /** the library name (`system`) or the path of the file */
    name: string;
    header: string | undefined;
}

export function parseLibrarySpecifier(specifier: string): LibrarySpecifier | undefined
{
    const query = specifier.indexOf('?header=');
    const target = query < 0 ? specifier : specifier.slice(0, query);
    const header = query < 0 ? undefined : specifier.slice(query + '?header='.length);
    // the header name goes into an `#include`
    if (header !== undefined && !/^[A-Za-z0-9_+.\/\-]+$/.test(header))
        return undefined;

    if (target.startsWith('lib:'))
    {
        const name = target.slice('lib:'.length);
        return /^[A-Za-z0-9_+.\-]+$/.test(name) ? { kind: 'system', name, header } : undefined;
    }
    if (target === 'Cargo.toml' || target.endsWith('/Cargo.toml'))
        return { kind: 'cargo', name: target, header };
    if (target.endsWith('.a') || target.endsWith('.o'))
        return { kind: 'file', name: target, header };
    return undefined;
}
