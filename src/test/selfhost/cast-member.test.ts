import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('members of a cast and mapped types', () =>
{
    it('reads and writes through `(x as T)[key]` with a mapped type', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type Flags = { [key in string]?: number };
export function main(): i32
{
    const flags = {} as Flags;
    const name = "b" + "c";
    (flags as Flags)["a"] = 1;
    (flags as Flags)[name] = 2;
    const read = (flags as Flags)[name];
    puts(read.toString());
    puts(((flags as Flags)["a"]).toString());
    return 0 as i32;
}`);
        assert.match(out, /^2\n1\n$/);
    });
});
