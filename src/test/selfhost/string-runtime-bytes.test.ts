import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

const lines = (source: string) => runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
${source}
    return 0 as i32;
}
`).trimEnd().split('\n');

describe('native string methods and bytes', () =>
{
    it('concat, called as a method', () =>
    {
        assert.deepStrictEqual(lines(`
    const s = "é";
    puts("a".concat("b"));
    puts(s.concat("1", "2") + " " + s.concat("à").length + " " + s);
`), ['ab', 'é12 2 é']);
    });

    it('charCodeAt is a number', () =>
    {
        assert.deepStrictEqual(lines(`
    const s = "hé€";
    puts("" + s.charCodeAt(0) + " " + s.charCodeAt(1) + " " + s.charCodeAt(2) + " " + s.charCodeAt(3) + " " + s.charCodeAt(-1));
    puts("" + (s.charCodeAt(1) + 1));
`), ['104 233 8364 NaN NaN', '234']);
    });

    it('a byte above 127 widens without its sign', () =>
    {
        assert.deepStrictEqual(lines(`
    const bytes = new Uint8Array(1 as u32);
    bytes[0] = 195 as u8;
    const wide = bytes[0] as u32;
    const plain = bytes[0] as number;
    puts("" + (wide as number) + " " + plain);
`), ['195 195']);
    });

    it('slice, substring and at take negative positions', () =>
    {
        assert.deepStrictEqual(lines(`
    const s = "héllo";
    puts(s.slice(-3) + "|" + s.slice(1, -1) + "|" + s.slice(-10) + "|" + s.slice(2) + "|" + s.slice(3, 1));
    puts(s.substring(-2) + "|" + s.substring(3, -1) + "|" + s.at(-1) + "|" + s.at(1) + "|" + s.at(-9));
`), ['llo|éll|héllo|llo|', 'héllo|hél|o|é|']);
    });
});
