import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('dynamic call with a boxed argument', () =>
{
    it('hands an object boxed by a generic `any` parameter to a typed callee as the object itself', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Cur
{
    private _offset: number = 0;
    get offset(): number { return this._offset; }
}
class Plug
{
    can(src: Cur): boolean { return src.offset === 0; }
}
class Reg<TIn extends object>
{
    private items: object[] = [];
    add(p: object): void { this.items.push(p); }
    walk<T extends TIn>(expr: T): number
    {
        const key = 'can';
        let n = 0;
        for (let i = 0; i < this.items.length; i++)
        {
            const plugin = this.items[i] as Record<string, any>;
            if (plugin[key]?.(expr))
                n++;
        }
        return n;
    }
}
export function main(): i32
{
    const r = new Reg<any>();
    r.add(new Plug());
    if (r.walk(new Cur()) === 1)
        puts("one");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'one');
    });
});
