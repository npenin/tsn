import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('Pointer<T>: a native pointer indexed by the width of T', () =>
{
    it('reads and writes elements at their own width', () =>
    {
        const out = runProgram(`
import { puts, calloc } from 'std:libc';
export function main(): i32
{
    const words = calloc(4 as u32, 4 as u32) as Pointer<i32>;
    words[0] = 258 as i32;
    words[3] = -7 as i32;
    const bytes = words as ptr as Pointer<u8>;
    if (bytes[0] === (2 as u8) && bytes[1] === (1 as u8) && bytes[2] === (0 as u8)) puts('bytes');
    if (words[3] === (-7 as i32)) puts('i32');
    const doubles = calloc(2 as u32, 8 as u32) as Pointer<f64>;
    doubles[1] = 2.5;
    if (doubles[1] === 2.5 && doubles[0] === 0) puts('f64');
    if (words.stride === (4 as u32) && bytes.stride === (1 as u32) && doubles.stride === (8 as u32)) puts('stride');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'bytes\ni32\nf64\nstride');
    });

    it('TypedArray<T> holds a fixed number of raw elements', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const small = new TypedArray<u8>(5 as u32);
    small.fill(200 as u8);
    small.data[4] = 7 as u8;
    const wide = new TypedArray<i32>(3 as u32);
    wide.data[2] = -9 as i32;
    if (small.length === (5 as u32) && small.data[0] === (200 as u8) && small.data[4] === (7 as u8)) puts('u8');
    if (wide.length === (3 as u32) && wide.data[2] === (-9 as i32) && wide.data[0] === (0 as i32)) puts('i32');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'u8\ni32');
    });
});
