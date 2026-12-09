import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('destructuring the output of a generic result', () =>
{
    it('keeps the array type of a destructured property', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Spec { alias?: string }
interface Result<T> { success: boolean; output?: T }
class P
{
    static parse(): Result<{ imports: Spec[], from?: string }>
    {
        return { success: true, output: { imports: [{ alias: 'ns' }] } };
    }
}
export function main(): i32
{
    const result = P.parse();
    if (!result.success || !result.output) return 1 as i32;
    const { imports, from } = result.output;
    const alias = imports[0]?.alias;
    if (alias !== undefined) puts(alias);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'ns');
    });

    it('across modules, with overloads and a generic result from another module', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { P } from './lib.js';
export function main(): i32
{
    const result = P.parse({ required: true });
    if (!result.success || !result.output) return 1 as i32;
    const { imports, from } = result.output;
    const alias = imports[0]?.alias;
    if (alias !== undefined) puts(alias);
    return 0 as i32;
}
`, {
            'lib.tsn': `
import { Result } from './result.js';
export interface Spec { alias?: string }
export class P
{
    static parse(options: { required: true }): Result<{ imports: Spec[], from: string }>;
    static parse(options: { required: boolean }): Result<{ imports: Spec[], from?: string }>;
    static parse(options: { required: boolean }): Result<{ imports: Spec[], from?: string }>
    {
        return { success: true, output: { imports: [{ alias: 'ns' }] } };
    }
}
`,
            'result.tsn': `export interface Result<T> { success: boolean; output?: T }\n`,
        });
        assert.strictEqual(out.trim(), 'ns');
    });
});
