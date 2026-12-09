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

describe('multibyte strings (bytes are not characters)', () =>
{
    it('compare their whole content', () =>
    {
        assert.deepStrictEqual(lines(`
    const a = "é1";
    const b = "é2";
    puts("" + (a === b) + " " + (a !== b) + " " + (a === "é" + "1") + " " + ("日本語" === "日本誤"));
    const map = new Map<string, number>();
    map.set(a, 1);
    map.set(b, 2);
    const set = new Set<string>();
    set.add(a);
    set.add(b);
    puts("" + map.size + " " + map.get("é1") + " " + set.size);
`), ['false true true false', '2 1 2']);
    });

    it('are searched and cut by character', () =>
    {
        assert.deepStrictEqual(lines(`
    const s = "é1é2";
    puts(s.charAt(0 as u32) + "|" + s.charAt(1 as u32) + "|" + s.at(2 as u32));
    puts("" + s.indexOf("1") + " " + s.indexOf("é", 1 as u32) + " " + s.lastIndexOf("é") + " " + s.indexOf("x"));
    puts("" + s.includes("2") + " " + s.startsWith("1", 1 as u32) + " " + s.endsWith("é2") + " " + s.endsWith("é", 3 as u32));
    puts(s.slice(1) + "|" + s.slice(0, 1) + "|" + s.substring(2) + "|" + s.substring(3, 1) + "|" + s.slice(3, 1));
    puts("é-à-b".split("-").join("|") + " " + "é1".split("").join("|") + " " + "é".split("abcdef").join("|"));
    puts("é-à".replace("à", "oo") + " " + "é-à".replace("é", "a") + " " + "é-à-é".replaceAll("é", "à"));
    puts("" + "é€".codePointAt(0) + " " + "é€".codePointAt(1));
`), [
            'é|1|é',
            '1 2 2 -1',
            'true true true true',
            '1é2|é|é2|1é|',
            'é|à|b é|1 é',
            'é-oo a-à à-à-à',
            '233 8364',
        ]);
    });

    it('keep every byte when transformed', () =>
    {
        assert.deepStrictEqual(lines(`
    const r = "é1".repeat(2 as u32);
    puts(r + " " + r.length);
    puts("éa1".toUpperCase() + " " + "ÉAB".toLowerCase());
    const t = "\\t é à  ".trim();
    puts("[" + t + "] " + t.length);
    const left = "é1".padStart(4 as u32, "-");
    puts(left + " " + left.length + " " + "é1".padEnd(5 as u32, "àb") + " " + "5".padStart(4 as u32, "ab"));
`), [
            'é1é1 4',
            'éA1 Éab',
            '[é à] 3',
            '--é1 4 é1àbà aba5',
        ]);
    });
});
