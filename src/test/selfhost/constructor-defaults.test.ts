import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('constructor default parameters', () =>
{
    it('are applied when the argument is omitted, also for parameter properties', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class A { public n: number; constructor(n: number = 7) { this.n = n; } }
class B { constructor(public n: number = 8, public readonly label: string = "b") { } }
export function main(): i32
{
    puts("" + new A().n + "," + new A(3).n);
    puts("" + new B().n + new B().label + "," + new B(5, "x").n);
    return 0 as i32;
}`);
        assert.equal(out, '7,3\n8b,5\n');
    });
});
