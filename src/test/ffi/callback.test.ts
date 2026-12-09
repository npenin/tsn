import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../selfhost/run-program.js';

const program = (sorting: string, declarations = '') => `import { puts, calloc } from 'std:libc';
${declarations}
native function compare(a: ptr, b: ptr): i32
{
    if (a[0] < b[0])
        return (0 as i32) - (1 as i32);
    return 1 as i32;
}
export function main(): i32
{
    const bytes = calloc(4 as i32, 1 as i32);
    bytes[0] = 99 as u8;
    bytes[1] = 97 as u8;
    bytes[2] = 98 as u8;
    ${sorting}
    puts(bytes as cstring);
    return 0 as i32;
}`;

describe('C callbacks', () =>
{
    it('passes a native function as a C function pointer', () =>
    {
        const out = runProgram(program('qsort(bytes, 3 as u64, 1 as u64, compare);', 'native function qsort(base: ptr, count: u64, size: u64, order: ptr): void;'));
        assert.equal(out.trim(), 'abc');
    });

    it('does so for a function imported from a library', () =>
    {
        const out = runProgram(program('qsort(bytes, 3 as u64, 1 as u64, compare);', "import { qsort } from 'lib:c' with { header: 'stdlib.h' };"));
        assert.equal(out.trim(), 'abc');
    });
});
