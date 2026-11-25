import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('indexed access on boxed values', () =>
{
    it('indexes a string taken from Object.entries of a mapped type', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type Mods<T extends string> = { [K in T]?: boolean };
function names<T extends string>(m: Mods<T>): string[]
{
    return Object.entries(m).filter(e => e[0].startsWith('is') && e[1]).map(e => e[0][2]!.toLowerCase() + e[0].substring(3));
}
export function main(): i32
{
    const r = names({ isPublic: true, isStatic: false } as Mods<'isPublic' | 'isStatic'>);
    if (r.length === 1) puts(r[0]!);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'public');
    });

    it('indexes an optional array of a typeRef with non-null assertions', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Ref { name: string; typeArgs?: Ref[] }
function count(a: Ref, b: Ref): number
{
    let n = 0;
    for (let i = 0; i < a.typeArgs!.length; i++)
        if (a.typeArgs![i]!.name === b.typeArgs![i]!.name) n++;
    return n;
}
export function main(): i32
{
    const x: Ref = { name: 'x', typeArgs: [{ name: 'a' }, { name: 'b' }] };
    const y: Ref = { name: 'x', typeArgs: [{ name: 'a' }, { name: 'c' }] };
    if (count(x, y) === 1) puts("one");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'one');
    });
});
