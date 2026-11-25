import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('member names that start with a modifier keyword', () =>
{
    it('a method called staticTarget is not `static` + Target', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class A
{
    emit(): string { return this.staticTarget() + this.asyncValue(); }
    private staticTarget(): string { return 'ok'; }
    private asyncValue(): string { return '!'; }
}
export function main(): i32
{
    puts(new A().emit());
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'ok!');
    });
});
