import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a boolean parameter with a default', () =>
{
    it('keeps what the caller passes', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
class Runner { run(x: number, flag: boolean = false): void { puts(flag ? 'yes' : 'no'); } }
function off(flag: boolean = false): void { puts(flag ? 'yes' : 'no'); }
function on(flag: boolean = true): void { puts(flag ? 'yes' : 'no'); }
function bare(flag = false): void { puts(flag ? 'yes' : 'no'); }
export function main(): i32
{
    off(); off(false); off(true);
    on(); on(false); on(true);
    bare(); bare(true);
    new Runner().run(1, true);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim().split('\n').join(' '), 'no no yes yes no yes no yes yes');
    });
});
