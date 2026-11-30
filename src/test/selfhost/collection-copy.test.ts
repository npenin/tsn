import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`new Set(set)` / `new Map(map)`', () =>
{
    it('copies the entries, independently of the original', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(v: boolean): void { if (v) puts('yes'); else puts('no'); }
export function main(): i32
{
    const map = new Map<string, string>();
    map.set('a', 'x');
    map.set('b', 'y');
    const copy = new Map(map);
    show(copy.size === 2 && copy.get('a') === 'x');
    copy.set('c', 'z');
    show(map.size === 2);
    const set = new Set<string>();
    set.add('a');
    const other = new Set(set);
    show(other.size === 1 && other.has('a'));
    const maybe: Map<string, string> | undefined = map.size > 0 ? map : undefined;
    const third = new Map<string, string>(maybe);
    show(third.size === 2 && third.get('b') === 'y');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'yes\nyes\nyes\nyes');
    });
});
