import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('members of a type imported with `import type` only', () =>
{
    it('are read with their declared types', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { Matcher } from './matcher.js';
export function main(): i32
{
    const matcher = new Matcher<string>();
    const found = matcher.count([{ type: 'infix', precedence: 60 }, { type: 'prefix', precedence: 80 }], 1);
    if (found === 11) puts("one"); else puts("wrong");
    return 0 as i32;
}
`, {
            'types.ts': `
export type Base<K> = { type: string; precedence: number; tag?: K };
export type Infix<K> = Base<K> & { type: 'infix' };
export type Prefix<K> = Base<K> & { type: 'prefix' };
export type Op<K> = Infix<K> | Prefix<K>;
export type Group<K, T extends Op<K> = Op<K>> = { token: string; operators: T[] };
`,
            'matcher.ts': `
import type { Infix, Op, Group } from './types.js';
export class Matcher<N>
{
    count(items: Op<N>[], min: number): number
    {
        const groups: Group<N, Infix<N>>[] = [{ token: '+', operators: items as unknown as Infix<N>[] }];
        const kept = groups.map(group => ({ ...group, operators: group.operators.filter(op => op.type === 'infix' && op.precedence > min) }));
        const first = groups[0]!;
        const firstOp = first.operators[0]!;
        const isInfix = firstOp.type === 'infix' && firstOp.precedence > min;
        return kept[0]!.operators.length + (isInfix ? 10 : 0);
    }
}
`,
        });
        assert.strictEqual(out.trim(), 'one');
    });
});
