import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('indexing an object with a generic string key', () =>
{
    it('reads the property named by the key', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type Phase = 'parse' | 'emit';
function has<TPhase extends Phase>(phase: TPhase, ext: any): boolean
{
    return !!ext[phase];
}
export function main(): i32
{
    const ext = { parse: () => 1 };
    puts(has('parse', ext) ? "yes" : "no");
    puts(has('emit', ext) ? "yes" : "no");
    return 0 as i32;
}`);
        assert.equal(out, 'yes\nno\n');
    });
});
