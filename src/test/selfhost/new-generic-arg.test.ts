import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('new of a generic class as an argument', () =>
{
    it('infers the type argument from the constraint', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Ctx { n: number }
interface Plugin<C> { run(c: C): number }
class W<C extends Ctx> implements Plugin<C>
{
    run(c: C): number { return c.n; }
}
class Reg
{
    items: Plugin<any>[] = [];
    add<C>(p: Plugin<C>): void { this.items.push(p); }
}
export function main(): i32
{
    const r = new Reg();
    r.add(new W());
    if (r.items.length === 1) puts("ok");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'ok');
    });

    it('instantiates a class declared later in the file', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Ctx { n: number }
class Reg
{
    items: W<any>[] = [];
    constructor() { this.items.push(new W()); }
}
export function main(): i32
{
    const r = new Reg();
    if (r.items.length === 1) puts("ok");
    return 0 as i32;
}
class W<C extends Ctx>
{
    run(c: C): number { return c.n; }
}
`);
        assert.strictEqual(out.trim(), 'ok');
    });
});
