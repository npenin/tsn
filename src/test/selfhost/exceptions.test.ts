import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('exceptions (runtime)', () =>
{
    it('throw jumps to the nearest catch, across calls', () =>
    {
        const out = runProgram(program(`
    try
    {
        puts(risky(1).toString());
        puts(risky(5).toString());
        puts("not reached");
    }
    catch (e)
    {
        puts(e.message);
    }
    puts("after");`, `
function risky(n: number): number
{
    if (n > 2)
        throw new Error("too big");
    return n;
}`));
        assert.equal(out, '1\ntoo big\nafter\n');
    });

    it('nested try: inner catch, rethrow to the outer one', () =>
    {
        const out = runProgram(program(`
    try
    {
        try { throw new Error("inner"); }
        catch (e) { puts(e.message); throw new Error("again"); }
    }
    catch (e)
    {
        puts(e.message);
    }`));
        assert.equal(out, 'inner\nagain\n');
    });

    it('finally runs after normal completion and after a caught exception; try/finally rethrows', () =>
    {
        const out = runProgram(program(`
    try { puts("a"); } finally { puts("fa"); }
    try { throw new Error("x"); } catch (e) { puts("c"); } finally { puts("fc"); }
    try
    {
        try { throw new Error("boom"); } finally { puts("cleanup"); }
    }
    catch (e)
    {
        puts(e.message);
    }`));
        assert.equal(out, 'a\nfa\nc\nfc\ncleanup\nboom\n');
    });

    it('returning from inside a try removes its handler', () =>
    {
        const out = runProgram(program(`
    puts(first().toString());
    try { throw new Error("later"); } catch (e) { puts(e.message); }`, `
function first(): number
{
    try { return 7; } catch (e) { return 0; }
}`));
        assert.equal(out, '7\nlater\n');
    });

    it('user error classes extend Error', () =>
    {
        const out = runProgram(program(`
    try { throw new Failure("bad", 42); }
    catch (e) { puts(e.message); }`, `
class Failure extends Error
{
    code: number;
    constructor(message: string, code: number) { super(message); this.code = code; }
}`));
        assert.equal(out, 'bad\n');
    });

    it('a try inside a loop and variables assigned in the try are visible after', () =>
    {
        const out = runProgram(program(`
    let failures = 0;
    for (let i = 0; i < 4; i++)
    {
        try { if (i % 2 === 1) throw new Error("odd"); }
        catch (e) { failures = failures + 1; }
    }
    puts(failures.toString());`));
        assert.equal(out, '2\n');
    });
});
