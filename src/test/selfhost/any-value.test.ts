import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('any / unknown as tagged values', () =>
{
    it('boxes at call boundaries and compares by tag and content', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function same(a: unknown, b: string): boolean { return a === b; }
function sameNumber(a: unknown, b: number): boolean { return a === b; }
export function main(): i32
{
    if (same("x", "x")) puts("string eq");
    if (!same("x", "y")) puts("string ne");
    if (!same(5, "5")) puts("tag differs");
    if (sameNumber(5, 5)) puts("number eq");
    if (!sameNumber(true, 1)) puts("bool vs number");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'string eq\nstring ne\ntag differs\nnumber eq\nbool vs number');
    });
});
