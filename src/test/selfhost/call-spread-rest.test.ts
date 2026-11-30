import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('`...xs` passed to a rest parameter', () =>
{
    it('passes the elements, for arrays, class methods and functions', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
function join(first: string, ...rest: string[]): void
{
    puts(first + rest.join(','));
}
class Sink
{
    take(...items: string[]): void
    {
        puts(items.join(';'));
    }
}
export function main(): i32
{
    const a: string[] = ['a', 'b'];
    const c: string[] = ['c'];
    join('>', ...a, 'x', ...c);
    new Sink().take(...c, ...a);
    const all: string[] = ['z'];
    all.push(...a);
    all.unshift(...c, ...a);
    puts(all.join(''));
    all.splice(0, all.length, ...c, ...a);
    puts(all.join(''));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '>a,b,x,c\nc;a;b\ncabzab\ncab');
    });
});
