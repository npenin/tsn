import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a function value called with fewer arguments than it declares', () =>
{
    it('reads the omitted ones as undefined', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Plugin
{
    run(first: string, second: string, third?: string): void
    {
        puts(first + second + (third ?? ' no third'));
    }
}
type Runner = (first: string, second: string) => void;
function noisy(a: string, b: string, c: string, d: string): void { }
export function main(): i32
{
    const plugin: any = new Plugin();
    const name: string = 'run';
    noisy('1', '2', '3', '4');
    plugin[name]('a', 'b');
    const held: Runner = (first: string, second: string, third?: string) => puts(first + second + (third ?? ' none'));
    noisy('1', '2', '3', '4');
    held('c', 'd');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'ab no third\ncd none');
    });
});
