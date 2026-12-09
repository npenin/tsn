import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a number read through `?.`', () =>
{
    it('is `undefined` when absent, and equal to another absent one', () =>
    {
        const out = runProgram(`
interface Ref { args?: string[]; }
interface Box { n: number; ok: boolean; }
function field(box: Box | undefined): string { return \`\${box?.n} \${box?.ok}\`; }
function same(a: Ref, b: Ref): boolean { return a.args?.length === b.args?.length; }
export function main(): i32
{
    const a: Ref = {};
    const b: Ref = { args: ['x'] };
    console.log(same(a, a), same(a, b), same(b, b), a.args?.length, b.args?.length);
    console.log(a.args?.length ?? 7, (b.args?.length ?? 0) + 1);
    console.log('(' + a.args?.length + ')', String(b.args?.length), \`[\${a.args?.length}]\`);
    console.log(field(undefined), field({ n: 5, ok: false }));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'true false true undefined 1\n7 2\n(undefined) 1 [undefined]\nundefined undefined 5 false');
    });
});
