import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('built-ins the compiler sources use', () =>
{
    it('passes `Array.isArray` as a type guard', () =>
    {
        const out = runProgram(`
export function main(): i32
{
    const mixed: (string | number[])[] = ['a', [1, 2], 'b', [3]];
    const lists = mixed.filter(Array.isArray);
    let sum = 0;
    for (const list of lists)
        for (const n of list)
            sum += n;
    const test = Array.isArray;
    console.log(lists.length, sum, test([1]), test('a'));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '2 6 true false');
    });

    it('walks a Set and a Map with forEach', () =>
    {
        const out = runProgram(`
export function main(): i32
{
    const names = new Set<string>(['z']);
    new Set<string>(['a']).forEach(member => names.add(member));
    names.forEach((name, again, set) => console.log(name, again, set.size));
    new Map<string, number>([['x', 1.5]]).forEach((value, key) => console.log(key, value));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'z z 2\na a 2\nx 1.5');
    });

    it('calls Object.hasOwnProperty', () =>
    {
        const out = runProgram(`
export function main(): i32
{
    const o: Record<string, unknown> = { a: 1 };
    console.log(Object.hasOwnProperty.call(o, 'a'), Object.hasOwnProperty.call(o, 'constructor'));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'true false');
    });
});
