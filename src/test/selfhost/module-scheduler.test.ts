import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('module scheduler', () =>
{
    it('advances a diamond of imports once each, dependencies first', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
import { left } from './left';
import { right } from './right';
export function main(): i32
{
    puts(left() + right());
    return 0 as i32;
}`, {
            'base.tsn': `export function base(): string { return "b"; }`,
            'left.tsn': `import { base } from './base';\nexport function left(): string { return "l" + base(); }`,
            'right.tsn': `import { base } from './base';\nexport function right(): string { return "r" + base(); }`,
        });
        assert.equal(out.trim(), 'lbrb');
    });

    it('keeps a module that is only imported for its types out of the build', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
import type { Shape } from './shape';
function area(s: Shape): number { return s.w * s.h; }
export function main(): i32
{
    puts("ok");
    return 0 as i32;
}`, {
            'shape.tsn': `export interface Shape { w: number; h: number; }`,
        });
        assert.equal(out.trim(), 'ok');
    });

    it('tolerates an import cycle instead of waiting on it', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
import { isEven } from './even';
export function main(): i32
{
    if (isEven(4 as i32)) puts("even");
    return 0 as i32;
}`, {
            'even.tsn': `import { isOdd } from './odd';\nexport function isEven(n: i32): boolean { if (n == (0 as i32)) return true; return isOdd(n - (1 as i32)); }`,
            'odd.tsn': `import { isEven } from './even';\nexport function isOdd(n: i32): boolean { if (n == (0 as i32)) return false; return isEven(n - (1 as i32)); }`,
        });
        assert.equal(out.trim(), 'even');
    });
});
