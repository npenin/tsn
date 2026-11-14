import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('dynamic keys', () =>
{
    it('reads and writes properties with a runtime string key', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const o: { [key: string]: number } = {};
    const k = "a" + "b";
    o[k] = 5;
    o["c"] = 6;
    o[k] = o[k] + 1;
    puts(o[k].toString());
    puts(o["c"].toString());
    puts(o["ab"].toString());
    return 0 as i32;
}`);
        assert.match(out, /^6\n6\n6\n$/);
    });
});
