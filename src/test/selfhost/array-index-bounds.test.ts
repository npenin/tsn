import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('indexing an array of references out of range', () =>
{
    it('is undefined, past the end and before the start', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Item { name: string }
export function main(): i32
{
    const items: Item[] = [{ name: 'a' }];
    const words: string[] = [];
    words.push('x');
    for (let i = 0; i < 3; i++)
    {
        const item = items[i];
        if (item)
            puts(item.name);
        else
            puts('none');
    }
    puts(items[0 - 1] === undefined ? 'none' : 'read');
    puts(words[1] === undefined ? 'none' : 'read');
    puts(words[0]!);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a\nnone\nnone\nnone\nnone\nx');
    });
});
