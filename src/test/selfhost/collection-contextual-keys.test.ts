import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`new Map()` / `new Set()` typed by where it goes', () =>
{
    it('compares string keys by content', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function show(v: boolean): void { if (v) puts('yes'); else puts('no'); }
const outer = new Map<string, Map<string, number>>();
type Seen = Set<string>;
function made(): Set<string> { return new Set(); }
function aliased(): Seen { return new Set(); }
function param(m: Set<string> = new Set()): Set<string> { return m; }
function take(m: Set<string>): boolean { m.add('k' + 'ey'); return m.has('ke' + 'y'); }
export function main(): i32
{
    const key: string = 'ke' + 'y';
    const r = made();
    r.add('k' + 'ey');
    show(r.has(key));
    const al = aliased();
    al.add('k' + 'ey');
    show(al.has(key));
    const p = param();
    p.add('k' + 'ey');
    show(p.has(key));
    show(take(new Set()));
    let c = outer.get('x');
    if (!c)
    {
        c = new Map();
        outer.set('x', c);
    }
    c.set('k' + 'ey', 1);
    show(c.has(key));
    const t: Set<string> = key ? new Set() : new Set();
    t.add('k' + 'ey');
    show(t.has(key));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'yes\nyes\nyes\nyes\nyes\nyes');
    });
});
