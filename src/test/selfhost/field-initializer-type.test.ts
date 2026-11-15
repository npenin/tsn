import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('class fields without an annotation', () =>
{
    it('take the type of their initializer (widened), also in string concatenation', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Emitter
{
    private counter = 0;
    next(): string
    {
        const label = "x." + this.counter;
        this.counter++;
        return label;
    }
}
export function main(): i32
{
    const e = new Emitter();
    e.next();
    puts(e.next());
    return 0 as i32;
}`);
        assert.equal(out, 'x.1\n');
    });
});
