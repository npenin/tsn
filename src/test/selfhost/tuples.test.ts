import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string): string => `import { puts } from 'std:libc';\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('tuples (runtime)', () =>
{
    it('tuple literal, index and destructuring', () =>
    {
        const out = runProgram(program(`
    const t: [string, number] = ["x", 5];
    const [a, b] = t;
    puts(a);
    puts("" + (b + 1));
    puts(t[0]);`));
        assert.equal(out, 'x\n6\nx\n');
    });

    it('for (const [k, v] of map.entries())', () =>
    {
        const out = runProgram(program(`
    const m = new Map<string, number>();
    m.set("a", 1);
    m.set("b", 2);
    let total = 0;
    for (const [k, v] of m.entries())
    {
        total = total + v;
        puts(k);
    }
    puts("" + total);`));
        assert.equal(out, 'a\nb\n3\n');
    });

    it('destructured parameters (functions and lambdas) and Map.entries().forEach', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
function f([a, b]: [string, number]): number
{
    puts(a);
    return b + 1;
}
export function main(): i32
{
    const m = new Map<string, number>();
    m.set("a", 1);
    m.set("b", 2);
    let total = 0;
    m.entries().forEach(([k, v]) => { total = total + v; });
    puts("" + total);
    puts("" + f(["z", 4]));
    return 0 as i32;
}
`);
        assert.equal(out, '3\nz\n5\n');
    });
});
