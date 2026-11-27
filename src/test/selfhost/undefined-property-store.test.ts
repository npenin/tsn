import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('storing undefined in a property', () =>
{
    it('reads back as absent for an optional string field', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Ctx
{
    mode?: string | undefined;
    reset(): void { this.mode = undefined; }
}
function present(c: Ctx, previous: object | undefined): boolean { return !!(previous || c.mode); }
export function main(): i32
{
    const c = new Ctx();
    c.mode = "x";
    if (present(c, undefined)) puts("set");
    c.reset();
    if (present(c, undefined)) puts("still set"); else puts("cleared");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'set\ncleared');
    });
});
