import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('arrays from filter / map', () =>
{
    it('can be indexed with a runtime index', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const s = "a//b";
    const a = s.split("/").filter(x => x.length > 0);
    const out: string[] = [];
    for (let i = 0; i < a.length; i++)
        out.push(a[i]);
    puts(out.join("+"));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a+b');
    });

    it('lambdas of different modules do not clash', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { parts } from './lib';
export function main(): i32
{
    puts(parts("a//b").join("+"));
    puts("x//y".split("/").filter(x => x.length > 0).join("-"));
    return 0 as i32;
}
`, { 'lib.tsn': 'export function parts(s: string): string[]\n{\n    return s.split("/").filter(x => x.length > 0);\n}\n' });
        assert.strictEqual(out.trim(), 'a+b\nx-y');
    });
});
