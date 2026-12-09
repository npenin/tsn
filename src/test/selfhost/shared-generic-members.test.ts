import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('members of a generic class that do not depend on `T` are compiled once', () =>
{
    it('shares them between the instantiations, in the module and across modules', () =>
    {
        const out = runProgram(`
import { Box } from './box.js';
native class Counter<T>
{
    count: number = 10;
    constructor(public last: T) {}
    bump(): void { this.count++; }
    take(value: T): void { this.last = value; this.bump(); }
}
export function main(): i32
{
    const a = new Box<number>(2.5);
    const b = new Box<string>('x');
    a.set(-1.5);
    console.log(a.value, a.count, a.doubled, a.total(), b.value, b.total());
    a.reset();
    console.log(a.count, a.total(), a.both(), b.both());
    const c = new Counter<string>('a');
    c.take('b');
    console.log(c.last, c.count);
    return 0 as i32;
}
`, {
            'box.tsn': `
export native class Box<T>
{
    count: number;
    private hits: number = 3;
    value: T;
    constructor(value: T) { this.count = 1; this.value = value; }
    reset(): void { this.count = 0; }
    get doubled(): number { return this.count * 2; }
    total(): number { return this.count + this.hits; }
    set(v: T): void { this.value = v; this.touch(); }
    touch(): void { this.count++; }
    both(): number { this.set(this.value); return this.total(); }
}
`,
        });
        assert.strictEqual(out.trim(), '-1.5 2 4 5 x 4\n0 3 4 5\nb 11');
    });
});
