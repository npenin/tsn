import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('do-while (runtime)', () =>
{
    it('runs the body first, supports break and a false condition', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
export function main(): i32
{
    let n = 0;
    do { n++; if (n === 3) break; } while (true);
    puts(n.toString());
    let k = 10;
    do { k++; } while (k < 5);
    puts(k.toString());
    return 0 as i32;
}`);
        assert.equal(out.trim(), '3\n11');
    });
});
