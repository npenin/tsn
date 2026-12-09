import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a string literal holding \\0', () =>
{
    it('counts it, alone, at the end and through concatenation', () =>
    {
        const out = runProgram(`
import { printf } from 'std:libc';
export function main(): i32
{
    const name: string = "abc";
    const trailing: string = "x\\0";
    const template = \`\${name}\\0\`;
    const joined = name + "\\0" + "d";
    printf("%d %d %d %d\\n", trailing.length as i32, template.length as i32, joined.length as i32, "\\0".length as i32);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '2 4 5 1');
    });
});
