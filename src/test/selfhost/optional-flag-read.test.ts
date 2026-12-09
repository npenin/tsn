import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('reading an optional boolean flag through an interface', () =>
{
    it('sees the flag a class initialised', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Plugin { isPostfix?: boolean; name: string; }
class Marked implements Plugin
{
    readonly isPostfix = true;
    name = 'marked';
}
class Plain implements Plugin
{
    name = 'plain';
}
function isPostfix(plugin: Plugin): boolean
{
    return typeof plugin === 'object' && plugin !== null && (plugin.isPostfix ?? false);
}
export function main(): i32
{
    if (isPostfix(new Marked())) puts("marked"); else puts("marked-no");
    if (isPostfix(new Plain())) puts("plain-yes"); else puts("plain");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'marked\nplain');
    });
});
