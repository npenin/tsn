import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a Set or Map built from data without type arguments', () =>
{
    it('compares string keys by content', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Param { name: string; }
interface Holder<K> { params: Param[]; extra?: K; }
function show(v: boolean): void { if (v) puts('yes'); else puts('no'); }
function check<K>(holder: Holder<K>, wanted: string): void
{
    const names = new Set(holder.params.map(param => param.name));
    show(names.has(wanted));
    const table = new Map(holder.params.map(param => [param.name, 1]));
    show(table.has(wanted));
}
export function main(): i32
{
    const made: string = 'T' + 'In';
    check<number>({ params: [{ name: 'TIn' }] }, made);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'yes\nyes');
    });
});
