import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (extra: string, body: string): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('walls found compiling parser/parser.ts (rung 9)', () =>
{
    it('typeof narrows an unknown value to string', () =>
    {
        const out = runProgram(program(`
function suffix(value: unknown): string
{
    if (typeof value === 'string')
        return value + "!";
    return "none";
}`, `    puts(suffix("a"));`));
        assert.equal(out, 'a!\n');
    });

    it('Object.entries on a Record gives typed tuples to a destructuring lambda', () =>
    {
        const out = runProgram(program(`
function total(rec: Record<string, number[]>): number
{
    const sizes = Object.entries(rec).map(([name, values]) => values.length);
    return sizes.length;
}`, `    puts(total({ a: [1, 2], b: [3] } as Record<string, number[]>).toString());`));
        assert.equal(out, '2\n');
    });

    it('a call of a non-null assertion (`o.m!(x)`) calls the member', () =>
    {
        const out = runProgram(program(`
interface Op { twice?: (a: number) => number }
function run(op: Op, x: number): number
{
    return op.twice!(x);
}`, `    puts(run({ twice: (a: number) => a * 2 }, 4).toString());`));
        assert.equal(out, '8\n');
    });

    it('a default parameter takes the type of its default value', () =>
    {
        const out = runProgram(program(`
function depth(name: string, level = 0): number
{
    if (level > 2)
        return level;
    return depth(name, level + 1);
}`, `    puts(depth("a").toString());`));
        assert.equal(out, '3\n');
    });

    it('a generic interface read through a Map of its instances substitutes its arguments', () =>
    {
        const out = runProgram(program(`
interface Item { n: number }
interface Box<T> { output?: T | undefined }
function sum(boxes: Map<string, Box<Item[]>>): number
{
    let total = 0;
    for (const box of boxes.values())
        for (const item of box.output ?? [])
            total += item.n;
    return total;
}`, `    const boxes = new Map<string, Box<Item[]>>();\n    boxes.set("a", { output: [{ n: 1 }, { n: 2 }] });\n    puts(sum(boxes).toString());`));
        assert.equal(out, '3\n');
    });

    it('an optional callback typed by a function alias can be called', () =>
    {
        const out = runProgram(program(`
type Lookup = (name: string) => number;
function find(name: string, lookup?: Lookup): number
{
    return lookup?.(name) ?? -1;
}`, `    puts(find("abc", (s: string) => s.length).toString());`));
        assert.equal(out, '3\n');
    });
});
