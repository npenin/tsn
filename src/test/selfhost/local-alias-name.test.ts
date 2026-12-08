import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('an alias declared inside a function', () =>
{
    it('does not stand for an interface of the same name in another module', () =>
    {
        const out = runProgram(`
import { count } from './other.js';
import { first } from './use.js';
import type { Context } from './types.js';
export function main(): i32
{
    const context: Context = { stack: [{ variables: new Map() }] };
    console.log(count(), first(context));
    return 0 as i32;
}
`, {
            'types.ts': `
export interface Scope { variables: Map<string, number>; }
export interface Context { stack: Scope[]; }
`,
            'other.ts': `
export function count(): number
{
    type Scope = Map<string, string>;
    const scope: Scope = new Map<string, string>();
    scope.set('a', 'b');
    return scope.size;
}
`,
            'use.ts': `
import type { Context } from './types.js';
export function first(context: Context): number
{
    context.stack[0]!.variables.set('x', 1);
    return context.stack[0]!.variables.size;
}
`,
        });
        assert.strictEqual(out.trim(), '1 1');
    });
});
