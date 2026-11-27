import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('object spread stored in a typed array', () =>
{
    it('elements read back as plain objects', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface A<K> { type: 'a'; precedence: number; kind: K; parameters: number[]; }
interface B<K> { type: 'b'; precedence: number; kind: K; extra: number; }
type Op<K> = A<K> | B<K>;
interface Entry<K> { name: string; operators: Op<K>[]; }
class Registry<K>
{
    private readonly entries: Entry<K>[] = [];
    register(op: Op<K>): void
    {
        const matching: Entry<K> = { name: 'x', operators: [op] };
        this.entries.push(matching);
        if (op.type === 'a')
        {
            const commutated = { ...op, parameters: [op.parameters[1]!, op.parameters[0]!] };
            matching.operators.push(commutated);
        }
    }
    count(): number
    {
        const group = this.entries[0]!;
        let n = 0;
        if (group.operators.some(o => o.type == 'a')) n = n + 1;
        if (group.operators.filter(o => o.precedence == 1).length == 2) n = n + 1;
        return n;
    }
}
export function main(): i32
{
    const r = new Registry<string>();
    r.register({ type: 'a', precedence: 1, kind: 'x', parameters: [1, 2] });
    if (r.count() == 2) puts("two");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'two');
    });
});
