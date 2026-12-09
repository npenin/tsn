import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a Set / Map whose key type is not known', () =>
{
    it('compares text by content and still finds numbers and objects', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(v: boolean): void { if (v) puts('yes'); else puts('no'); }
function holds<T>(items: T[], wanted: T): boolean { return new Set(items).has(wanted); }
export function main(): i32
{
    const loose = new Set<any>();
    const object = { n: 1 };
    loose.add('con' + 'cat');
    loose.add(7);
    loose.add(object);
    show(loose.has('concat'));
    show(loose.has(7));
    show(loose.has(object));
    show(loose.has({ n: 1 }));
    show(loose.has(8));
    show(holds(['con' + 'cat'], 'concat'));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'yes\nyes\nyes\nno\nno\nyes');
    });
});
