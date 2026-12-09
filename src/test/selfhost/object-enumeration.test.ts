import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('Object.keys / values / entries', () =>
{
    it('enumerates the own properties of a plain object', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const o = { a: 1, b: 2, c: 3 };
    const keys = Object.keys(o);
    puts(keys.join(","));
    puts(keys.length.toString());
    let total = 0;
    for (const k of Object.keys(o))
        total = total + 1;
    puts(total.toString());
    const names: { [key: string]: string } = { x: "one", y: "two" };
    puts(Object.values(names).join("+"));
    for (const [k, v] of Object.entries(o))
        puts(k + "=" + v.toString());
    return 0 as i32;
}`);
        assert.match(out, /^a,b,c\n3\n3\none\+two\na=1\nb=2\nc=3\n$/);
    });
});
