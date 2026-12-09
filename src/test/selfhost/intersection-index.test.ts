import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('intersection with an index-signature alias', () =>
{
    it('a declared member wins over the index signature of an aliased part', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type Flags<K extends string = string> = { [key in \`is\${K}\`]?: boolean | undefined };
type Mods<K extends string = string> = Flags<K> & { visibility?: 'public' | 'private' | undefined };
function make(): Mods { const r: Mods = {}; r.visibility = 'private'; return r; }
export function main(): i32
{
    const m = make();
    puts(m.visibility ?? 'public');
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'private');
    });
});
