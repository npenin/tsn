import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('object literal with a spread followed by properties', () =>
{
    it('keeps the later properties', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Op { kind: string; type: string; precedence: number; }
const base = { kind: 'function', precedence: 1 };
const ops: Op[] = [
    { ...base, type: 'infix', precedence: 60 },
    { ...base, type: 'prefix' },
];
export function main(): i32
{
    if (ops[0]!.type === 'infix') puts("infix"); else puts("infix-lost");
    if (ops[1]!.type === 'prefix') puts("prefix"); else puts("prefix-lost");
    if (ops[0]!.precedence === 60) puts("sixty"); else puts("sixty-lost");
    if (ops.filter(op => op.type === 'infix' && op.precedence > 0).length === 1) puts("filtered"); else puts("filter-lost");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'infix\nprefix\nsixty\nfiltered');
    });
});
