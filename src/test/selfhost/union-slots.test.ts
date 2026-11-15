import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('heterogeneous unions (tagged slots)', () =>
{
    it('object property typed string | number | boolean', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Lit { value: string | number | boolean }
function show(l: Lit): void
{
    const v = l.value;
    if (typeof v === 'string')
    {
        const s: string = v;
        puts(s);
        return;
    }
    if (typeof v === 'number')
    {
        puts(v.toString());
        return;
    }
    puts("yes");
}
export function main(): i32
{
    show({ value: "hi" });
    show({ value: 42 });
    show({ value: true });
    return 0 as i32;
}`);
        assert.equal(out, 'hi\n42\nyes\n');
    });
});
