import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('object literals, interfaces, destructuring, spread (runtime)', () =>
{
    it('object literals are plain objects; interfaces describe them', () =>
    {
        const out = runProgram(program(`
    const p = { x: 1, y: 2 };
    puts(p.x.toString());
    p.y = 5;
    puts(norm1(p).toString());
    const q: Point = { x: 10, y: 20 };
    puts(norm1(q).toString());`, `
interface Point { x: number; y: number; }
function norm1(p: Point): number { return p.x + p.y; }`));
        assert.equal(out, '1\n6\n30\n');
    });

    it('shorthand properties, nested objects, function-valued properties', () =>
    {
        const out = runProgram(program(`
    const x = 4, y = 5;
    const o = { x, y };
    puts((o.x + o.y).toString());
    const inner = { a: { b: 7 } };
    puts(inner.a.b.toString());
    const api = { n: 3, inc: (v: number): number => v + 1 };
    puts(api.inc(api.n).toString());`));
        assert.equal(out, '9\n7\n4\n');
    });

    it('object and array destructuring (rename, nested, rest)', () =>
    {
        const out = runProgram(program(`
    const o = { x: 1, y: 2, inner: { z: 3 } };
    const { x, y: why } = o;
    puts((x + why).toString());
    const { inner: { z } } = o;
    puts(z.toString());
    const xs: number[] = [10, 20, 30, 40];
    const [a, b] = xs;
    puts((a + b).toString());
    const [first, ...others] = xs;
    puts(others.length.toString());
    puts(first.toString());`));
        assert.equal(out, '3\n3\n30\n3\n10\n');
    });

    it('array and object spread', () =>
    {
        const out = runProgram(program(`
    const xs: number[] = [1, 2];
    const ys = [...xs, 3, ...xs];
    puts(ys.length.toString());
    puts(ys[3].toString());
    const o = { x: 1, z: 9 };
    const p = { ...o, y: 2, z: 3 };
    puts(p.x.toString());
    puts(p.y.toString());
    puts(p.z.toString());`));
        assert.equal(out, '5\n1\n1\n2\n3\n');
    });

    it('interfaces can extend other interfaces', () =>
    {
        const out = runProgram(program(`
    const c: Circle = { x: 1, y: 2, r: 5 };
    puts(describe(c).toString());`, `
interface Point { x: number; y: number; }
interface Circle extends Point { r: number; }
function describe(c: Circle): number { return c.x + c.y + c.r; }`));
        assert.equal(out, '8\n');
    });
});

describe('optional chaining (runtime)', () =>
{
    it('a?.b and ?? on a missing object', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
class B { n: number = 4; }
export function main(): i32
{
    const a: B | undefined = new B();
    const none: B | undefined = undefined;
    puts((a?.n ?? 0).toString());
    puts((none?.n ?? 7).toString());
    return 0 as i32;
}
`);
        assert.equal(out, '4\n7\n');
    });
});

describe('short-circuit && / || (runtime)', () =>
{
    it('the right side is not evaluated when the left decides, any operand is a condition', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
class B { n: number = 4; }
export function main(): i32
{
    const none: B | undefined = undefined;
    const some: B | undefined = new B();
    puts(none && none.n ? "y" : "n");
    puts(some && some.n ? "y" : "n");
    puts(none || some ? "y" : "n");
    puts(0 || 0 ? "y" : "n");
    return 0 as i32;
}
`);
        assert.equal(out, 'n\ny\ny\nn\n');
    });
});
