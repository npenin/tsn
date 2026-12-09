import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a class only the type of which is imported', () =>
{
    it('keeps the type of a field its initial value gives', () =>
    {
        const out = runProgram(`
import { bump } from './use.js';
import { Counter } from './counter.js';
export function main(): i32
{
    const counter = new Counter();
    bump(counter);
    console.log(counter.count);
    return 0 as i32;
}
`, {
            'counter.ts': `export class Counter { count = 0; }\n`,
            'use.ts': `
import type { Counter } from './counter.js';
export function bump(counter: Counter): void { counter.count++; }
`,
        });
        assert.strictEqual(out.trim(), '1');
    });
});
