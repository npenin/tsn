import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('numeric enums in arithmetic', () =>
{
    it('add to numbers as parameters and accumulate with +=', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
enum Score { Bad = -1, Zero = 0, Good = 2 }
function total(a: Score, b: Score): number
{
    let sum = 0;
    sum += a;
    return sum + b;
}
export function main(): i32
{
    puts("" + total(Score.Good, Score.Bad));
    return 0 as i32;
}`);
        assert.equal(out, '1\n');
    });
});
