import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('for-of over elements of a union type, narrowed by `typeof` in the body', () =>
{
    it('reads each element as the union, not as the type the test narrows it to', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(label: string, v: boolean): void { puts(label + (v ? ' yes' : ' no')); }
function hasText(items: (number | string)[]): boolean
{
    for (const item of items)
        if (typeof item === 'string')
            return true;
    return false;
}
function hasTextInMap(values: Map<string, number | string>): boolean
{
    for (const item of values.values())
        if (typeof item === 'string')
            return true;
    return false;
}
export function main(): i32
{
    const mixed: (number | string)[] = [1, 'a'];
    const numbers: (number | string)[] = [1, 2];
    const map = new Map<string, number | string>();
    map.set('k', 'text');
    show('array with text', hasText(mixed));
    show('array of numbers', hasText(numbers));
    show('map with text', hasTextInMap(map));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'array with text yes\narray of numbers no\nmap with text yes');
    });
});
