import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`??` between numbers that may both be absent', () =>
{
    it('stays `undefined`, so that a further fallback applies', () =>
    {
        const out = runProgram(`
const tags = new Map<string, number>();
function either(a: string, b: string): number | undefined { return tags.get(a) ?? tags.get(b); }
export function main(): i32
{
    tags.set('a', 6);
    console.log(either('a', 'b'), either('b', 'a'), either('b', 'c'), either('b', 'c') ?? 12);
    console.log(tags.get('b') ?? tags.get('c') ?? 12, tags.get('b') ?? undefined);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '6 6 undefined 12\n12 undefined');
    });
});
