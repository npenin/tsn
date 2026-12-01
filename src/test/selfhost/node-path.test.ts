import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('node:path shim', () =>
{
    it('named imports', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { join, dirname, basename, extname, normalize, resolve, relative, isAbsolute } from 'node:path';
export function main(): i32
{
    puts(join("a", "b", "../c.txt"));
    puts(dirname("/x/y/z.ts"));
    puts(basename("/x/y/z.ts"));
    puts(basename("/x/y/z.ts", ".ts"));
    puts(extname("/x/y/z.ts"));
    puts(normalize("./a//b/./c/.."));
    puts(resolve("/a/b", "../c"));
    puts(relative("/a/b/c", "/a/d"));
    if (isAbsolute("/q") && !isAbsolute("q")) puts("abs");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a/c.txt\n/x/y\nz.ts\nz\n.ts\na/b\n/a/c\n../../d\nabs');
    });
});

describe('namespace and default imports', () =>
{
    it('import path from, import * as', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import path from 'node:path';
import * as p2 from 'node:path';
export function main(): i32
{
    puts(path.join("a", "b"));
    puts(p2.basename("/x/y.ts", ".ts"));
    puts(path.dirname("/x/y.ts"));
    puts(path.sep);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a/b\ny\n/x\n/');
    });
});

describe('resolve of a relative path', () =>
{
    it('starts from the working directory', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { resolve } from 'node:path';
import { process } from 'node:process';
export function main(): i32
{
    const resolved: string = resolve("x", "../y");
    const expected: string = process.cwd() + "/y";
    if (resolved === expected)
        puts("from cwd");
    else
        puts(resolved + " instead of " + expected);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'from cwd');
    });
});
