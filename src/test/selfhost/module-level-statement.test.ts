import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a statement at module level', () =>
{
    it('runs before main, in source order', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function note(text: string): string { puts(text); return text; }
const first: string = note('initializer');
note('call');
if (first === 'initializer')
{
    puts('if');
}
for (let i = 0; i < 2; i++)
    puts('loop');
export function main(): i32
{
    puts('main');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'initializer\ncall\nif\nloop\nloop\nmain');
    });
});
