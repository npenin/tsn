import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const header = `import { puts } from 'std:libc';\n`;

/** each case: [pattern, flags, subject, expected]; expected = whole match or '-' */
const cases: [string, string, string, string][] = [
    ['a+b', '', 'xxaaab', 'aaab'],
    ['a+b', '', 'xxc', '-'],
    ['^abc$', '', 'abc', 'abc'],
    ['^abc$', '', 'abcd', '-'],
    ['[a-c]+', '', 'xxbcaz', 'bca'],
    ['[^a-c]+', '', 'abxyc', 'xy'],
    ['\\d+', '', 'ab123c', '123'],
    ['\\w+\\s\\w+', '', '  foo bar!', 'foo bar'],
    ['a|bc|d', '', 'xxbcx', 'bc'],
    ['(ab)+', '', 'xababab', 'ababab'],
    ['colou?r', '', 'color', 'color'],
    ['a{2,3}', '', 'aaaa', 'aaa'],
    ['a{2}', '', 'a', '-'],
    ['a.*?b', '', 'axbxb', 'axb'],
    ['a.*b', '', 'axbxb', 'axbxb'],
    ['\\bfoo\\b', '', 'a foo b', 'foo'],
    ['foo(?=bar)', '', 'foobaz foobar', 'foo'],
    ['foo(?!bar)', '', 'foobar foobaz', 'foo'],
    ['ABC', 'i', 'xabcx', 'abc'],
    ['[a-z]+', 'i', 'HeLLo', 'HeLLo'],
];

describe('RegExp runtime', () =>
{
    it('matches a table of patterns', () =>
    {
        const body = cases.map(([pattern, flags, subject], i) =>
            `    const r${i} = new RegExp("${pattern.replace(/\\/g, '\\\\')}", "${flags}");\n`
            + `    const m${i} = r${i}.exec("${subject}");\n`
            + `    if (m${i}) puts(m${i}[0]); else puts("-");`).join('\n');
        const out = runProgram(`${header}export function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`);
        assert.deepEqual(out.trim().split('\n'), cases.map(c => c[3]));
    });

    it('captures groups, index and lastIndex with the g flag', () =>
    {
        const out = runProgram(`${header}export function main(): i32
{
    const r = new RegExp("(\\\\d+)-(\\\\w)", "g");
    const m = r.exec("ab 12-x 34-y");
    puts(m[1]);
    puts(m[2]);
    puts(r.matchIndex.toString());
    puts(r.lastIndex.toString());
    const n = r.exec("ab 12-x 34-y");
    puts(n[1]);
    if (r.exec("ab 12-x 34-y")) puts("more"); else puts("done");
    puts(r.lastIndex.toString());
    return 0 as i32;
}`);
        assert.equal(out.trim(), '12\nx\n3\n7\n34\ndone\n0');
    });

    it('sticky only matches at lastIndex', () =>
    {
        const out = runProgram(`${header}export function main(): i32
{
    const r = new RegExp("b", "y");
    if (r.test("ab")) puts("bad"); else puts("miss");
    r.lastIndex = 1;
    if (r.test("ab")) puts("hit"); else puts("bad");
    return 0 as i32;
}`);
        assert.equal(out.trim(), 'miss\nhit');
    });
});
