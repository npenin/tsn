import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a static and an instance method with the same name', () =>
{
    it('are two different functions', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Reader
{
    base: number = 10;
    static parse(text: string, extra?: number): number { return text.length + (extra ?? 0); }
    parse(text: string): number { return Reader.parse(text, this.base) * 2; }
}
export function main(): i32
{
    const reader = new Reader();
    if (Reader.parse('abc') === 3) puts("static"); else puts("static-wrong");
    if (reader.parse('abc') === 26) puts("instance"); else puts("instance-wrong");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'static\ninstance');
    });
});
