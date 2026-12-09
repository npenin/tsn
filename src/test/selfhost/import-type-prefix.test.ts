import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('import specifiers that start with `type`', () =>
{
    it('imports typesEqual and typeName, and still honours the type modifier', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { typesEqual, typeName, type Shape } from './lib.js';
export function main(): i32
{
    const s: Shape = { n: 2 };
    if (typesEqual(1, 1)) puts(typeName(s.n));
    return 0 as i32;
}
`, {
            'lib.tsn': `
export interface Shape { n: number }
export function typesEqual(a: number, b: number): boolean { return a === b; }
export function typeName(n: number): string { return n === 2 ? "two" : "other"; }
`,
        });
        assert.strictEqual(out.trim(), 'two');
    });
});
