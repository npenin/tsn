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
interface Inner { items: Item[]; }
interface Module { globals?: Item[]; inner?: Inner; }
function look(mod: Module | undefined): void
{
    const found = mod?.globals?.find(item => item.name === 'b');
    puts(found?.name ?? 'none');
    const chained = (mod?.globals as Item[] | undefined)?.find(item => item.name === 'a');
    const deeper = mod?.inner?.items.find(item => item.name === 'z');
    puts(deeper?.name ?? chained?.name ?? 'none');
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
        assert.strictEqual(out.trim(), 'b\na\nnone\na\nnone\nnone\nnone\nnone');
    });
});
