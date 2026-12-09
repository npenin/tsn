import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`splice` without a count', () =>
{
    it('removes everything from the start index on', () =>
    {
        const out = runProgram(`
class Holder
{
    private readonly late: number[] = [];
    add(n: number): void { this.late.push(n); }
    commit(into: number[]): number { into.push(...this.late.splice(0)); return this.late.length; }
}
export function main(): i32
{
    const a: number[] = [];
    for (let i = 0; i < 17; i++) a.push(i);
    const b = a.splice(3);
    console.log(a.length, b.length, b[0], b[13]);
    const h = new Holder();
    for (let i = 0; i < 17; i++) h.add(i);
    const out: number[] = [];
    console.log(h.commit(out), out.length);
    const some = [1, 2, 3, 4];
    console.log(some.splice(1, 2).join(), some.join(), some.splice(-1).join(), some.join());
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '3 14 3 16\n0 17\n2,3 1,4 4 1');
    });
});

describe('a parameter left out before a `...rest` one', () =>
{
    it('gets its default', () =>
    {
        const out = runProgram(`
class Joiner
{
    join(first: string, count: number = 3, ...rest: string[]): string { return first + count + rest.length; }
}
function plain(first: string, count: number = 5, ...rest: string[]): string { return first + count + rest.length; }
export function main(): i32
{
    const j = new Joiner();
    console.log(j.join('a'), j.join('b', 1, 'x'), plain('c'), plain('d', 2, 'x', 'y'));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a30 b11 c50 d22');
    });
});
