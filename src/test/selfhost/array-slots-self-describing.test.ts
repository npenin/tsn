import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('the slots of an array say what they hold', () =>
{
    // `i32[]` / `u8[]` are `TypedArray`s now (no `any` view yet, and no literal: JSVALUE_REFACTOR_PLAN.md, the array class); a growable array of native
    // integers is `ECMAScriptArray<JSNative<i32>>`, which does not exist yet
    it('reads integers, booleans, strings and nested arrays of a typed array seen as any', { todo: 'native arrays are TypedArray<T>: no literal and no any view yet' }, () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function seen(v: any): any { return v; }
export function main(): i32
{
    const ints: i32[] = [10 as i32, -20 as i32, 30 as i32];
    const bytes: u8[] = [200 as u8, 7 as u8];
    const flags: boolean[] = [true, false];
    const words: string[] = ["a", "b"];
    const grid: number[][] = [[1, 2], [3, 4]];
    const a = seen(ints);
    const b = seen(bytes);
    const f = seen(flags);
    const w = seen(words);
    const g = seen(grid);
    if ((a[1] as number) === -20) puts('int');
    if ((b[0] as number) === 200) puts('byte');
    if (f[0] === true && f[1] === false) puts('flags');
    puts(w[1] as string);
    const row = g[1];
    if ((row[0] as number) === 3) puts('grid');
    // typed reads of the same arrays
    if (ints[2] === (30 as i32) && bytes[0] === (200 as u8)) puts('typed');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'int\nbyte\nflags\nb\ngrid\ntyped');
    });

    it('reads a string array filled by push, splice, concat and map, seen as any', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function seen(v: any): any { return v; }
export function main(): i32
{
    const words: string[] = [];
    words.push("x");
    words.push("y" + "z");
    const more = words.concat(["w"]);
    const upper = more.map(s => s + "!");
    const w = seen(upper);
    puts(w[0] as string);
    puts(w[1] as string);
    puts(w[2] as string);
    const joined = (seen(more) as string[]).join(",");
    puts(joined);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'x!\nyz!\nw!\nx,yz,w');
    });
});
