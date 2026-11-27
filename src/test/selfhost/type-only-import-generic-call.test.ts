import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a generic method of a type-only imported class', () =>
{
    it('applies the explicit type argument', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { Matcher } from './matcher.js';
import { Registry } from './registry.js';
export function main(): i32
{
    const registry = new Registry<string>();
    registry.add({ type: 'infix', precedence: 60 });
    registry.add({ type: 'prefix', precedence: 80 });
    const matcher = new Matcher<string>();
    matcher.attach(registry);
    if (matcher.count(1) === 1) puts("one"); else puts("wrong");
    return 0 as i32;
}
`, {
            'types.ts': `
export type Base<K> = { type: string; precedence: number; tag?: K };
export type Infix<K> = Base<K> & { type: 'infix' };
export type Prefix<K> = Base<K> & { type: 'prefix' };
export type Op<K> = Infix<K> | Prefix<K>;
`,
            'registry.ts': `
import type { Op } from './types.js';
export class Registry<K>
{
    items: Op<K>[] = [];
    add(op: Op<K>): void { this.items.push(op); }
    all<T extends Op<K> = Op<K>>(): T[] { return this.items as unknown as T[]; }
}
`,
            'matcher.ts': `
import type { Infix } from './types.js';
import type { Registry } from './registry.js';
export class Matcher<N>
{
    private registry?: Registry<N> | undefined;
    attach(registry: Registry<N>): void { this.registry = registry; }
    count(min: number): number
    {
        const all = this.registry?.all<Infix<N>>();
        if (!all) return 0;
        return all.filter(op => op.type === 'infix' && op.precedence > min).length;
    }
}
`,
        });
        assert.strictEqual(out.trim(), 'one');
    });
});
