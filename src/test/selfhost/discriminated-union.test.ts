import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

describe('discriminated unions (narrowing on x.kind)', () =>
{
    it('narrows in switch cases and in if / guard clauses', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
type Shape = { kind: 'circle', r: number } | { kind: 'rect', w: number, h: number };

function area(s: Shape): number
{
    switch (s.kind)
    {
        case 'circle':
            return s.r;
        case 'rect':
            return s.w * s.h;
    }
    return 0;
}

function height(s: Shape): number
{
    if (s.kind === 'circle')
        return s.r;
    return s.h;
}

export function main(): i32
{
    const c: Shape = { kind: 'circle', r: 3 };
    const r: Shape = { kind: 'rect', w: 4, h: 5 };
    puts(area(c).toString());
    puts(area(r).toString());
    puts(height(r).toString());
    return 0 as i32;
}`);
        assert.equal(out.trim(), '3\n20\n5');
    });

    it('narrows through an optional alias union (A | undefined after if (x))', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
type A = { kind: 'a'; name: string } | { kind: 'b' };
function f(x: A | undefined): string
{
    if (x)
    {
        switch (x.kind)
        {
            case 'a':
                return x.name;
            case 'b':
                return "b";
        }
    }
    return "none";
}
export function main(): i32
{
    puts(f({ kind: 'a', name: "n" }));
    puts(f({ kind: 'b' }));
    puts(f(undefined));
    return 0 as i32;
}`);
        assert.equal(out.trim(), 'n\nb\nnone');
    });
});
