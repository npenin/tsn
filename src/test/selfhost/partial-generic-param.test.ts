import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('Partial<Options<T>> parameters', () =>
{
    it('read members of the viewed interface', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Options<T> { size?: number; label?: string; }
class Holder<T>
{
    public total: number;
    constructor(public readonly options: Partial<Options<T>> = {})
    {
        if (options && !options.label)
            (options as Partial<Options<T>>).label = "none";
        this.total = options.size ?? 0;
    }
}
export function main(): i32
{
    const h = new Holder<string>({ size: 3 });
    puts("" + h.total + h.options.label);
    return 0 as i32;
}`);
        assert.equal(out, '3none\n');
    });
});
