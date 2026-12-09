import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('built-in classes written in the dialect', () =>
{
    it('uses `Object.keys` and `Boolean` as functions', () =>
    {
        const out = runProgram(`
export function main(): i32
{
    const record: Record<string, number> = { a: 1, b: 2 };
    const keys = Object.keys;
    console.log(keys(record).join(','), ['', 'x', 'y'].filter(Boolean).join(','));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a,b x,y');
    });

    // (each makes a runtime module import one that imports it back)
    it('uses static methods of `Array` and `String` as functions', () =>
    {
        const out = runProgram(`
export function main(): i32
{
    const isArray = Array.isArray;
    console.log(isArray([1]), isArray('a'), [65, 233].map(String.fromCharCode).join(''));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'true false Aé');
    });
});
