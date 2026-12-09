import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a let without initializer', () =>
{
    it('reads as undefined until assigned', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Mods { flag: boolean; }
function pick(set: boolean): Mods | undefined
{
    let found: Mods | undefined;
    if (set) found = { flag: true };
    return found;
}
export function main(): i32
{
    const a: Mods[] = [];
    for (let i = 0; i < 20; i++) { const noise: Mods = { flag: true }; a.push(noise); }
    if (pick(false)) puts("garbage"); else puts("undefined");
    if (pick(true)) puts("set"); else puts("unset");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'undefined\nset');
    });
});
