import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('enums (runtime)', () =>
{
    it('members are constants, numbers count up, imported enums work', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
import { Color, N } from './a.js';
enum Local { X = 5, Y, Z }
export function main(): i32
{
    puts(Color.Blue);
    const a: number = N.C;
    puts(a.toString());
    const b: number = Local.Z;
    puts(b.toString());
    return 0 as i32;
}`, { 'a.tsn': "export enum Color { Red = 'red', Blue = 'blue' }\nexport enum N { A, B, C }\n" });
        assert.equal(out.trim(), 'blue\n2\n7');
    });
});
