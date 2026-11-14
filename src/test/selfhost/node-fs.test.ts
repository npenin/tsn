import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('node:fs shim', () =>
{
    it('write, exists, read back', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
export function main(): i32
{
    writeFileSync("fs-probe.txt", "hello\\nfile");
    if (existsSync("fs-probe.txt")) puts("exists");
    if (!existsSync("nope-nope.txt")) puts("missing");
    puts(readFileSync("fs-probe.txt", "utf8"));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'exists\nmissing\nhello\nfile');
    });
});
