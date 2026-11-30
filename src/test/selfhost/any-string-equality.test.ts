import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('an any / unknown value compared with a string', () =>
{
    it('compares the values, whatever the other side holds', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function check(value: any, other: unknown): void
{
    puts(value !== 'comment' ? 'differs' : 'same');
    puts('comment' === other ? 'same' : 'differs');
}
export function main(): i32
{
    check({ kind: 'x' }, 3);
    check('comment', 'comment');
    check(undefined, undefined);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'differs\ndiffers\nsame\nsame\ndiffers\ndiffers');
    });
});
