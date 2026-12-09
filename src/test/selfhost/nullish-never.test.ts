import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('?? with a left operand of type never', () =>
{
    it('is the right operand', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Base<T> { output?: T; }
class Mid extends Base<never>
{
    mode = "m";
    pick(): string { return this.output ?? this.mode; }
}
export function main(): i32
{
    puts(new Mid().pick());
    return 0 as i32;
}`);
        assert.equal(out, 'm\n');
    });
});
