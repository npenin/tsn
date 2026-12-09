import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('array methods come from the ECMAScriptArray dialect class', () =>
{
    it('splice, unshift, shift, reverse and concat on a plain array', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
export function main(): i32
{
    const list = ["b", "c"];
    list.unshift("a");
    const removed = list.splice(1, 1, "x", "y");
    puts(removed[0]);
    list.reverse();
    puts(list[0]);
    puts(list.shift());
    const joined = list.concat(removed);
    puts(joined[joined.length - 1]);
    const numbers = [1, 2, 3];
    numbers.unshift(0);
    if (numbers.lastIndexOf(3) === 3) puts("numbers");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'b\nc\nc\nb\nnumbers');
    });
});
