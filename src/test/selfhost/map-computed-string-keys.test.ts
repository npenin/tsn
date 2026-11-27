import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('Map with computed string keys', () =>
{
    it('finds an entry by an equal string built elsewhere', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Cache<T>
{
    private cache: Map<string, T> = new Map();
    private static cacheKey(path: string | undefined, offset: number, mode?: string): string
    {
        return (path ?? '<anon>') + (mode !== undefined ? '#' + mode : '') + ':' + offset;
    }
    add(path: string | undefined, offset: number, mode: string, value: T): void
    {
        this.cache.set(Cache.cacheKey(path, offset, mode), value);
    }
    get(path: string | undefined, offset: number, mode: string): T | undefined
    {
        return this.cache.get(Cache.cacheKey(path, offset, mode));
    }
}
export function main(): i32
{
    const cache = new Cache<number>();
    cache.add('memory:1', 1, 'expressions', 42);
    const found = cache.get('memory:1', 1, 'expressions');
    if (found === 42) puts("found"); else puts("missing");
    const other = cache.get('memory:1', 2, 'expressions');
    if (other) puts("wrong"); else puts("absent");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'found\nabsent');
    });
});
