import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('field initializers of a base class', () =>
{
    it('run for a derived class without a constructor', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
abstract class Base<T>
{
    private cache: Map<string, T> = new Map();
    protected add(key: string, value: T): void { this.cache.set(key, value); }
    count(): number { return this.cache.size; }
    abstract run(): boolean;
}
class Derived<N> extends Base<number>
{
    readonly isPostfix = true;
    private extra?: N;
    run(): boolean { this.add('a', 1); return true; }
}
export function main(): i32
{
    const d = new Derived<string>();
    d.run();
    if (d.count() == 1) puts("one");
    if (d.isPostfix) puts("flag");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'one\nflag');
    });
});
