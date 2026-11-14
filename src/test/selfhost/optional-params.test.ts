import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('optional object parameters (runtime)', () =>
{
    it('type literal members are typed; `a?.b` of a missing object is falsy', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
function f(options?: { visibility?: boolean, n?: number }): number
{
    if (options?.visibility) return 1;
    return 0;
}
class T { constructor(public readonly value: string) {} eq(c: string | undefined, i: number): boolean { return c == this.value[i]; } }
export function main(): i32
{
    const a: number = f({ visibility: true });
    const b: number = f();
    puts(a.toString());
    puts(b.toString());
    if (new T("abc").eq("c", 2)) puts("eq");
    return 0 as i32;
}`);
        assert.equal(out.trim(), '1\n0\neq');
    });
});
