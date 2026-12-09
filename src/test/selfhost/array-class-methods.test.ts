import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string): string => `import { puts } from 'std:libc';\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

// push / pop / slice are methods of the dialect array class (ecmascript-array.tsn), not compiler emitters
describe('array class methods: push, pop, slice', () =>
{
    it('push (several values, numbers keep their type), pop and length', () =>
    {
        const out = runProgram(program(`
    const xs: number[] = [];
    xs.push(1);
    xs.push(2.5, 3);
    puts(xs.length.toString());
    puts(xs[1].toString());
    puts(xs.pop().toString());
    puts(xs.length.toString());`));
        assert.equal(out, '3\n2.5\n3\n2\n');
    });

    it('slice with a missing end, a negative start and both bounds', () =>
    {
        const out = runProgram(program(`
    const ss: string[] = ["a", "b", "c"];
    puts(ss.slice(1).length.toString());
    puts(ss.slice(-1)[0]);
    puts(ss.slice(0, 2)[1]);
    puts(ss.slice(2, 2).length.toString());`));
        assert.equal(out, '2\nc\nb\n0\n');
    });

    it('pop on a string array and push of strings', () =>
    {
        const out = runProgram(program(`
    const ss: string[] = ["a"];
    ss.push("b", "c");
    puts(ss.pop());
    puts(ss.length.toString());`));
        assert.equal(out, 'c\n2\n');
    });
});
