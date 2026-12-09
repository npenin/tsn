import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('property write through a boxed any', () =>
{
    it('unboxes the receiver and stores a tagged value', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function mk(): any { const o: { [k: string]: unknown } = {}; return o; }
export function main(): i32
{
    const r = mk();
    r.a = 'y';
    r.loc = { s: 'b' };
    puts(r.a as string);
    const inner = r.loc as { s: string };
    puts(inner.s);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'y\nb');
    });
});
