import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('an exported number imported inside an import cycle', () =>
{
    it('is read as the module that defines it stores it', () =>
    {
        // (`b` is emitted before `main`, which defines what `b` imports)
        const out = runProgram(`
import { puts } from 'std:libc';
import { read } from './b.js';
export const size: number = 8;
export function main(): i32
{
    puts(read().toString());
    return 0 as i32;
}
`, {
            'b.tsn': `
import { size } from './main.js';
export function read(): number { return size; }
`,
        });
        assert.strictEqual(out.trim(), '8');
    });
});
