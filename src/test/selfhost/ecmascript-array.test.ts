import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

// `ECMAScriptArray` is written in the language (ecmascript-array.tsn); the backend knows nothing about it
const arrayModule = '../src/compiler/plugins/ecmascript-base/ecmascript-array.js';

describe('ECMAScriptArray (dialect class)', () =>
{
    it('splice, unshift, shift, reverse and concat follow ECMAScript', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { ECMAScriptArray } from '${arrayModule}';
export function main(): i32
{
    // the object behind a string array is an ECMAScriptArray: view it as one
    const list = ["b", "c"];
    const a = list as ptr as ECMAScriptArray<string>;
    a.unshift("a");
    const removed = a.splice(1, 1, "x", "y");
    const gone: string = removed[0];
    puts(gone);
    a.reverse();
    puts(list[0]);
    const first: string = a.shift();
    puts(first);
    const joined = a.concat(removed);
    const last: string = joined[joined.length - 1];
    puts(last);
    if (a.lastIndexOf(list[1]) === 1) puts("last");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'b\nc\nc\nb\nlast');
    });
});
