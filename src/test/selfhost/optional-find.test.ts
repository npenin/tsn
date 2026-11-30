import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`xs?.find(f)` on a missing array', () =>
{
    it('finds nothing', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Item { name: string; }
interface Module { globals?: Item[]; }
function look(mod: Module | undefined): void
{
    const found = mod?.globals?.find(item => item.name === 'b');
    puts(found?.name ?? 'none');
}
export function main(): i32
{
    look({ globals: [{ name: 'a' }, { name: 'b' }] });
    look({ globals: [{ name: 'a' }] });
    look({});
    look(undefined);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'b\nnone\nnone\nnone');
    });
});
