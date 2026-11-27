import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a.m?.(x) on a plain object', () =>
{
    it('skips the call when the method is missing and calls it when present', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class WithHook
{
    initialize(n: number): void { puts("hook"); }
}
class WithoutHook
{
    other(): void { }
}
interface Plugin { initialize?(n: number): void; }
function register(plugin: Plugin): void
{
    plugin.initialize?.(1);
}
export function main(): i32
{
    register(new WithoutHook());
    puts("skipped");
    register(new WithHook());
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'skipped\nhook');
    });
});
