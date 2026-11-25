import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('super(..) with fewer arguments than the base constructor', () =>
{
    it('passes undefined for the missing optional parameter', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
abstract class Base
{
    public readonly esc?: string | undefined;
    constructor(protected readonly a: string, escapeChar?: string)
    {
        if (escapeChar !== undefined)
            this.esc = escapeChar + '!';
    }
}
class Child extends Base
{
    constructor() { super('x'); }
    show(): void { if (this.esc === undefined) puts('none'); else puts(this.esc); }
}
export function main(): i32
{
    new Child().show();
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'none');
    });
});
