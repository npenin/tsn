import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('module-level state (runtime)', () =>
{
    it('non-constant module-level initializers run before main, imported modules first', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
import { Box } from './lib';
const shared = new Box(5);
const table = { n: 3 };
export function main(): i32
{
    puts(shared.v.toString());
    puts(table.n.toString());
    puts(Box.make().v.toString());
    return 0 as i32;
}
`, {
            'lib.tsn': `export class Box
{
    v: number;
    constructor(v: number) { this.v = v; }
    static make(): Box { return defaultBox; }
}
const defaultBox = new Box(9);
`,
        });
        assert.equal(out, '5\n3\n9\n');
    });

    it('a function can use a module-level variable declared after it', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
function read(): number { return table.n; }
const table = { n: 42 };
export function main(): i32
{
    puts(read().toString());
    return 0 as i32;
}
`);
        assert.equal(out, '42\n');
    });

    it('imported constants are read from the exporting module', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
import { k, s } from './lib';
export function main(): i32
{
    puts((k + 1).toString());
    puts(s);
    return 0 as i32;
}
`, { 'lib.tsn': 'export const k: number = 5;\nexport const s: string = "hi";\n' });
        assert.strictEqual(out.trim(), '6\nhi');
    });

    it('an optional function value of an imported module: `hook?.(x)` is undefined until it is set', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
import { setLoader, load } from './lib';
export function main(): i32
{
    puts(load("a") ?? "none");
    setLoader((name: string): string | undefined => "loaded " + name);
    puts(load("b") ?? "none");
    return 0 as i32;
}
`, {
            'lib.tsn': `export type Loader = (name: string) => string | undefined;
let loader: Loader | undefined;
export function setLoader(next: Loader): void
{
    loader = next;
}
export function load(name: string): string | undefined
{
    return loader?.(name);
}
`,
        });
        assert.equal(out, 'none\nloaded b\n');
    });
});
