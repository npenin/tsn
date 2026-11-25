import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('for with a non-boolean condition', () =>
{
    it('walks a chain until null', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Node { next: Node | undefined; constructor(public n: number, next?: Node) { this.next = next; } }
export function main(): i32
{
    const list = new Node(1, new Node(2, new Node(3)));
    let sum = 0;
    for (let c: Node | undefined = list; c; c = c.next)
        sum += c.n;
    puts("" + sum);
    return 0 as i32;
}`);
        assert.equal(out, '6\n');
    });
});
