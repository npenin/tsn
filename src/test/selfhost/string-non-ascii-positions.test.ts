import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('positions in a long non-ASCII string', () =>
{
    it('are right read forward, backward and by jumps', () =>
    {
        const out = runProgram(`
import { printf } from 'std:libc';
export function main(): i32
{
    const text: string = "é—a😀".repeat(200);
    let forward = 0;
    for (let i = 0; i < text.length; i++)
        forward += text.codePointAt(i)!;
    let backward = 0;
    for (let i = text.length - 1; i >= 0; i--)
        backward += text.codePointAt(i)!;
    printf("%d %d %d\\n", text.length as i32, (forward === backward ? 1 : 0) as i32, (forward / 200) as i32);
    printf("%d %d %d %d\\n", text.codePointAt(799)! as i32, text.codePointAt(1)! as i32, text.codePointAt(402)! as i32, text.indexOf("a", 500 as u32) as i32);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '800 1 137054\n128512 8212 97 502');
    });
});
