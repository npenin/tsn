import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a table of records looked up by a module name', () =>
{
    it('returns the record of a name through an imported function', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
import { getTable, isTable } from './lib.js';
export function main(): i32
{
    if (isTable('one'))
    {
        const table = getTable('one');
        const entry = table ? table['f'] : undefined;
        if (entry) puts(entry.name);
    }
    return 0 as i32;
}
`, {
            'lib.tsn': `
export interface Def { name: string }
export const Tables = {
    'one': { f: { name: 'ef' } },
    'two': { g: { name: 'gee' } },
};
export type TableName = keyof typeof Tables;
export function isTable(name: string): name is TableName
{
    return name in Tables;
}
export function getTable(name: string): Record<string, Def>
{
    return (Tables as Record<string, unknown>)[name] as Record<string, Def>;
}
`,
        });
        assert.strictEqual(out.trim(), 'ef');
    });
});
