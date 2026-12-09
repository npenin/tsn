import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('arrays (runtime)', () =>
{
    it('push, index read/write and length on number[]', () =>
    {
        const out = runProgram(program(`
    const a: number[] = [1, 2];
    a.push(3);
    a[0] = 10;
    puts(a[0].toString());
    puts(a[2].toString());
    puts(a.length.toString());`));
        assert.equal(out, '10\n3\n3\n');
    });

    it('starts empty and grows', () =>
    {
        const out = runProgram(program(`
    const a: number[] = [];
    a.push(10);
    a.push(20);
    a[1] = 25;
    let sum = 0;
    for (let i = 0; i < a.length; i++)
        sum += a[i];
    puts(sum.toString());`));
        assert.equal(out, '35\n');
    });

    it('for...of over number[]', () =>
    {
        const out = runProgram(program(`
    const a: number[] = [1, 2, 3];
    let total = 0;
    for (const x of a)
        total += x;
    puts(total.toString());`));
        assert.equal(out, '6\n');
    });

    it('string[] and class instances in arrays', () =>
    {
        const out = runProgram(program(`
    const s: string[] = ["a", "b"];
    s.push("c");
    puts(s[2]);
    const ps: P[] = [new P(), new P()];
    puts(ps[1].v.toString());`, 'class P { v: number = 7; }'));
        assert.equal(out, 'c\n7\n');
    });

    it('constructor arguments are converted to the parameter type', () =>
    {
        const out = runProgram(program(`
    const q = new Q(5);
    puts(q.v.toString());`, 'class Q { v: number = 1; constructor(a: number) { this.v = this.v + a; } }'));
        assert.equal(out, '6\n');
    });
});
