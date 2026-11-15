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
    const a = new ECMAScriptArray<string>();
    a.push("b", "c");
    a.unshift("a");
    const removed = a.splice(1, 1, "x", "y");
    puts(removed.at(0));
    a.reverse();
    puts(a.at(0));
    puts(a.shift());
    const joined = a.concat(removed);
    puts(joined.at(joined.length - 1));
    if (a.lastIndexOf(a.at(1)) === 1) puts("last");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'b\nc\nc\nb\nlast');
    });
});
