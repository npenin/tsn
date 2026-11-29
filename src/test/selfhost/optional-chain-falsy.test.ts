import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

const lines = (declarations: string, main: string) => runProgram(`
import { puts } from 'std:libc';
${declarations}
export function main(): i32
{
${main}
    return 0 as i32;
}
`).split('\n').slice(0, -1);

describe('`?.` only stops on null and undefined', () =>
{
    it('false and 0 are values', () =>
    {
        assert.deepStrictEqual(lines(`
function flag(b?: boolean) { puts(b?.toString() ?? "none"); }
function count(n?: number) { puts(n?.toString() ?? "none"); }
`, `
    flag(false);
    flag();
    count(0);
    count();
`), ['false', 'none', '0', 'none']);
    });

    it('the empty string is a value', () =>
    {
        assert.deepStrictEqual(lines(`
function show(s?: string)
{
    puts(s?.toString() ?? "none");
    puts("" + (s?.length ?? -1));
    puts(s?.concat("a") ?? "none");
}
`, `
    show("");
    show();
`), ['', '0', 'a', 'none', '-1', 'none']);
    });

    it('a character of a string that may be absent', () =>
    {
        assert.deepStrictEqual(lines(`
function first(s?: string) { puts(s?.[0]?.toUpperCase() ?? "none"); }
function at(i: number, s?: string) { puts(s?.[i] ?? "none"); }
function narrowed(s: string | null) { if (s) { puts(s[0] ?? "none"); } }
`, `
    first("a1");
    first();
    at(1, "é1");
    at(0);
    narrowed("a");
`), ['A', 'none', '1', 'none', 'a']);
    });

    it('a falsy value held as any is a value', () =>
    {
        assert.deepStrictEqual(lines(`
function show(a: any) { puts(\`\${a?.toString() ?? "none"}\`); }
`, `
    show(false);
    show(0);
    show("");
    show(undefined);
    show(null);
`), ['false', '0', '', 'none', 'none']);
    });
});
