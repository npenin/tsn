import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a `...rest` method called through an interface', () =>
{
    it('receives its trailing arguments as an array', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Context
{
    must(first: string, ...rest: string[]): string;
    maybe?(first: string, ...rest: string[] | number[]): string;
}
class Impl
{
    must(first: string, ...rest: string[]): string { return first + rest.join(','); }
    maybe(first: string, ...rest: string[]): string { return first + rest.length.toString(); }
}
function run(context: Context): void
{
    puts(context.must('m', 'x', 'y'));
    puts(context.must('m'));
    puts(context.maybe?.('o', 'x') ?? 'none');
    puts(context.maybe?.('o') ?? 'none');
}
export function main(): i32
{
    run(new Impl() as unknown as Context);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'mx,y\nm\no1\no0');
    });
});
