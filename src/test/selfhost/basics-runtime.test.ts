import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('runtime basics needed by the compiler sources', () =>
{
    it('string === / !== compare by content', () =>
    {
        const out = runProgram(program(`
    const a: string = "x" + "y";
    if (a === "xy") puts("eq");
    if (a !== "xz") puts("ne");
    if (a === "xz") puts("BAD");`));
        assert.equal(out, 'eq\nne\n');
    });

    it('functions of the same module can be called (forward and recursive)', () =>
    {
        const out = runProgram(program(`
    puts(fact(5).toString());
    puts(later().toString());`, `
export function fact(n: number): number { if (n <= 1) { return 1; } return n * fact(n - 1); }
export function later(): number { return 42; }`));
        assert.equal(out, '120\n42\n');
    });

    it('return converts the value to the declared return type', () =>
    {
        const out = runProgram(program(`
    puts(half().toString());`, `
export function half(): number { return 1; }`));
        assert.equal(out, '1\n');
    });

    it('array pop', () =>
    {
        const out = runProgram(program(`
    const a: number[] = [1, 2, 3];
    const last = a.pop();
    puts(last.toString());
    puts(a.length.toString());`));
        assert.equal(out, '3\n2\n');
    });

    it('field initializers run in the constructor', () =>
    {
        const out = runProgram(program(`
    const p = new P();
    puts((p.a + p.b).toString());`, 'class P { a: number = 40; b: number = 2; }'));
        assert.equal(out, '42\n');
    });

    it('a ternary of string literals can be passed to a call', () =>
    {
        const out = runProgram(program(`
    const yes: boolean = true;
    const no: boolean = false;
    puts(yes ? "a" : "b");
    puts(no ? "a" : "b");
    const picked = yes ? "x" : "y";
    puts(picked);`));
        assert.equal(out, 'a\nb\nx\n');
    });

    it('a ternary of string literals is a union of those literals; `let` widens it', () =>
    {
        const out = runProgram(program(`
    const yes: boolean = true;
    const kept = yes ? "a" : "b";
    const check: "a" | "b" = kept;
    puts(check);
    let widened = yes ? "x" : "y";
    widened = "anything";
    puts(widened);`));
        assert.equal(out, 'a\nanything\n');
    });

    it('parameters typed `T | undefined` (string and class)', () =>
    {
        const out = runProgram(program(`
    puts(describe("x"));
    puts(describe(undefined));
    puts(known(new P()) ? "known" : "unknown");`, `
class P { v: number = 0; }
export function describe(s: string | undefined): string { if (s === undefined) { return "none"; } return s; }
export function known(p: P | undefined): boolean { if (p) { return true; } return false; }`));
        assert.equal(out, 'x\nnone\nknown\n');
    });

    it('i32 arithmetic and comparison', () =>
    {
        const out = runProgram(program(`
    const a = 3 as i32;
    const b = 4 as i32;
    if (a + b === (7 as i32)) puts("seven");
    if (a < b) puts("less");
    if (a !== b) puts("different");`));
        assert.equal(out, 'seven\nless\ndifferent\n');
    });
});
