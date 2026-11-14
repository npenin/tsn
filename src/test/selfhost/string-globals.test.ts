import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('String.fromCharCode / parseInt', () =>
{
    it('builds and runs', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    puts(String.fromCharCode(65) + String.fromCharCode(233));
    const n = parseInt("ff", 16);
    const m = parseInt("42");
    puts((n + m).toString());
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'Aé\n297'.trim());
    });

    it('string equality on the right of || and &&', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function f(a: string, b?: string): boolean { return b === undefined || a === b; }
export function main(): i32
{
    if (f("x", "x") && f("y", undefined)) puts("yes");
    return 0 as i32;
}
`);
        assert.match(out, /^yes\n$/);
    });
});

describe('String(x)', () =>
{
    it('converts numbers and strings', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const n = 42;
    puts(String(n) + "!");
    puts(String("a") + "b");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '42!\nab');
    });
});

describe('Number(x) / Boolean(x)', () =>
{
    it('converts', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const n = Number("41") + Number(1);
    puts(String(n));
    if (Boolean("x") && !Boolean(0)) puts("ok");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '42\nok');
    });
});
