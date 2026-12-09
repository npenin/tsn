import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a Map / Set keyed by `string | number`', () =>
{
    it('compares text by content and still finds numbers, also once hashed', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(v: boolean): void { if (v) puts('yes'); else puts('no'); }
export function main(): i32
{
    const map = new Map<string | number, number>();
    const set = new Set<PropertyKey>();
    map.set('con' + 'cat', 1);
    map.set(7, 2);
    set.add('con' + 'cat');
    show(map.has('concat'));
    show(map.has(7));
    show(map.has(8));
    show(map.has('7'));
    show(set.has('concat'));
    for (let i = 0; i < 20; i++)
        map.set('k' + i.toString(), i);
    map.set(100, 3);
    for (let i = 0; i < 4; i++)
        show(map.has('k13') && map.has(100) && map.has(7) && !map.has('k99') && !map.has(99));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'yes\nyes\nno\nno\nyes\nyes\nyes\nyes\nyes');
    });
});
