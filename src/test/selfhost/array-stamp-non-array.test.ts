import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('an object seen as an array, then stored as `any`', () =>
{
    it('is not written to', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function keep(items: string[]): any { return items; }
export function main(): i32
{
    const bag = { first: 'a', second: 'b', third: 'c', fourth: 'd' };
    const seen: any = keep(bag as unknown as string[]);
    puts(bag.first);
    puts(bag.fourth);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'a\nd');
    });
});
