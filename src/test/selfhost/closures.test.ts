import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('closures (runtime)', () =>
{
    it('an arrow function captures variables of its function by value', () =>
    {
        const out = runProgram(program(`
    const k = 3;
    const add = (x: number): number => x + k;
    puts(add(4).toString());`));
        assert.equal(out, '7\n');
    });

    it('callbacks: a lambda passed to a function-typed parameter', () =>
    {
        const out = runProgram(program(`
    const factor = 10;
    puts(apply((x: number): number => x * factor, 4).toString());
    puts(apply((x: number): number => x + 1, 4).toString());`, `
function apply(f: (x: number) => number, v: number): number { return f(v); }`));
        assert.equal(out, '40\n5\n');
    });

    it('a function can return a closure that outlives its frame', () =>
    {
        const out = runProgram(program(`
    const plusTwo = adder(2);
    const plusFive = adder(5);
    puts(plusTwo(1).toString());
    puts(plusFive(1).toString());`, `
function adder(n: number): (x: number) => number { return (x: number): number => x + n; }`));
        assert.equal(out, '3\n6\n');
    });

    it('block bodies, locals and several parameters', () =>
    {
        const out = runProgram(program(`
    const scale = 2;
    const f = (a: number, b: number): number =>
    {
        const sum = a + b;
        return sum * scale;
    };
    puts(f(3, 4).toString());`));
        assert.equal(out, '14\n');
    });

    it('a closure captures strings and objects', () =>
    {
        const out = runProgram(program(`
    const greeting = "hi";
    const o = new Box(5);
    const show = (): number => { puts(greeting); return o.v; };
    puts(show().toString());`, `
class Box { v: number; constructor(v: number) { this.v = v; } }`));
        assert.equal(out, 'hi\n5\n');
    });

    it('captured variables are shared: a closure can update them', () =>
    {
        const out = runProgram(program(`
    let count = 0;
    const inc = (): number => { count = count + 1; return count; };
    inc();
    inc();
    puts(count.toString());
    puts(inc().toString());`));
        assert.equal(out, '2\n3\n');
    });

    it('a counter factory: each call has its own captured variable', () =>
    {
        const out = runProgram(program(`
    const a = counter();
    const b = counter();
    a();
    a();
    puts(a().toString());
    puts(b().toString());`, `
function counter(): () => number
{
    let n = 0;
    return (): number => { n = n + 1; return n; };
}`));
        assert.equal(out, '3\n1\n');
    });

    it('named functions are values', () =>
    {
        const out = runProgram(program(`
    const f = twice;
    puts(f(4).toString());
    puts(apply(twice, 5).toString());`, `
function twice(x: number): number { return x * 2; }
function apply(f: (x: number) => number, v: number): number { return f(v); }`));
        assert.equal(out, '8\n10\n');
    });

    it('function expressions', () =>
    {
        const out = runProgram(program(`
    const f = function (x: number): number { return x + 1; };
    puts(f(4).toString());`));
        assert.equal(out, '5\n');
    });

    it('default and rest parameters', () =>
    {
        const out = runProgram(program(`
    puts(g(1).toString());
    puts(g(1, 2).toString());
    puts(sum(1, 2, 3).toString());`, `
function g(a: number, b: number = 5): number { return a + b; }
function sum(...xs: number[]): number { let t = 0; for (const x of xs) t += x; return t; }`));
        assert.equal(out, '6\n3\n6\n');
    });

    it('default parameters of methods', () =>
    {
        const out = runProgram(program(`
    const c = new Calc();
    puts(c.add(1).toString());
    puts(c.add(1, 10).toString());`, `
class Calc { add(a: number, b: number = 2): number { return a + b; } }`));
        assert.equal(out, '3\n11\n');
    });

    it('Array callbacks: forEach, map, filter, reduce, some, every, findIndex', () =>
    {
        const out = runProgram(program(`
    const xs: number[] = [1, 2, 3];
    let total = 0;
    xs.forEach((x: number): void => { total += x; });
    puts(total.toString());
    puts(xs.map((x: number): number => x * 2)[2].toString());
    puts(xs.filter((x: number): boolean => x > 1).length.toString());
    puts(xs.reduce((acc: number, x: number): number => acc + x, 10).toString());
    puts(xs.some((x: number): boolean => x === 2) ? "y" : "n");
    puts(xs.every((x: number): boolean => x > 1) ? "y" : "n");
    puts(xs.findIndex((x: number): boolean => x === 3).toString());`));
        assert.equal(out, '6\n6\n2\n16\ny\nn\n2\n');
    });

    it('lambda parameters take their types from the callee (bare and parenthesised)', () =>
    {
        const out = runProgram(program(`
    const xs: number[] = [1, 2, 3];
    puts(xs.map(x => x * 2)[2].toString());
    puts(xs.map((x) => x + 1)[0].toString());
    puts(xs.reduce((acc, x) => acc + x, 10).toString());
    puts(apply(x => x + 1, 4).toString());`, `
function apply(f: (x: number) => number, v: number): number { return f(v); }`));
        assert.equal(out, '6\n2\n16\n5\n');
    });

    it('object literal methods are function values', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const o = {
        greet(name: string): string { return "hi " + name; },
        twice(n: number): number { return n * 2; }
    };
    puts(o.greet("bob"));
    puts(o.twice(4).toString());
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'hi bob\n8');
    });
});
