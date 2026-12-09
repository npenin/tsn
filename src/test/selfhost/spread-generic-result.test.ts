import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('spreading the `T[]` a generic method returns', () =>
{
    it('gives elements of type `T`', () =>
    {
        const out = runProgram(`
interface Info { n: number; }
class Box<T>
{
    items: T[] = [];
    all(): T[] { return this.items; }
}
export function main(): i32
{
    const box = new Box<Info>();
    box.items.push({ n: 3 });
    const copy = [...box.all()];
    console.log(copy[0].n, [...box.all(), { n: 4 }].find(info => info.n === 4)?.n);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '3 4');
    });
});
