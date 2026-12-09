import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a regex literal evaluated many times', () =>
{
    it('keeps its own position and matches while sharing the compiled pattern', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function digits(): RegExp { return /([0-9]+)/g; }
export function main(): i32
{
    const first = digits();
    const second = digits();
    const a = first.exec("a1 b22")!;
    puts(a[1]!);
    const b = second.exec("x333")!;
    puts(b[1]!);
    const c = first.exec("a1 b22")!;
    puts(c[1]!);
    puts(/[0-9]+/.test("abc") ? "yes" : "no");
    puts(/[a-z]+/.test("abc") ? "yes" : "no");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '1\n333\n22\nno\nyes');
    });
});
