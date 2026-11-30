import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a property declared `string` that holds an object', () =>
{
    it('compares as different from any text', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function check(value: unknown): void
{
    const node = value as { type?: string };
    puts(node.type === 'param' ? 'param' : 'other');
    puts(node.type !== 'param' ? 'differs' : 'same');
}
export function main(): i32
{
    check({ type: 'param' });
    check({ type: { kind: 'primitive' } });
    check({});
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'param\nsame\nother\ndiffers\nother\ndiffers');
    });
});
