import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('telling "no value" from "failed" natively', () =>
{
    it('uses an explicit flag: null and undefined are one pointer in typed storage', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Found { name: string; failed?: boolean; }
function find(kind: number): Found | undefined
{
    if (kind === 0)
        return undefined;
    if (kind === 1)
        return { name: '', failed: true };
    return { name: 'base' };
}
export function main(): i32
{
    for (let kind = 0; kind < 3; kind++)
    {
        const found = find(kind);
        if (found?.failed)
            puts('failed');
        else
            puts(found?.name ?? 'none');
    }
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'none\nfailed\nbase');
    });
});
