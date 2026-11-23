import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

// `class X extends factory(..)`: the base is a constructor function made at run time, whose `.prototype` is assigned
// (the shape of `extendWalker` in pipeline/types.ts). Plain (non-native) classes only.
describe('ECMAScript runtime: constructor functions as class bases', () =>
{
    it('class extends a call returning a function whose prototype was assigned', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';

interface Walker { can(x: string): boolean; run(x: string): string }

function makeBase(can: (x: string) => boolean, run: (x: string) => string): new () => Walker
{
    const prototype = { can: can, run: run };
    const tmp = function () { };
    tmp.prototype = prototype;
    return tmp as any;
}

class Upper extends makeBase((x: string): boolean => x === "a", (x: string): string => x + "!") { }

export function main(): i32
{
    const u = new Upper();
    puts(u.run("hi"));
    if (u.can("a"))
        puts("can");
    return 0 as i32;
}`);
        assert.strictEqual(out.trim(), 'hi!\ncan');
    });
});
