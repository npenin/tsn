import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('leaving a try block by return / break / continue', () =>
{
    it('runs the finally block and removes the exception handler', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
let depth = 0;
function enter(): void { depth = depth + 1; }
function leave(): void { depth = depth - 1; }

function viaReturn(n: number): number
{
    enter();
    try
    {
        if (n > 5) return 2;
        n = n + 1;
    }
    finally
    {
        leave();
    }
    return 3;
}
function viaBreak(): number
{
    let total = 0;
    for (let i = 0; i < 5; i++)
    {
        enter();
        try
        {
            if (i === 2) break;
            total = total + 1;
        }
        finally
        {
            leave();
        }
    }
    return total;
}
function viaContinue(): number
{
    let total = 0;
    for (let i = 0; i < 4; i++)
    {
        enter();
        try
        {
            if (i === 1) continue;
            total = total + 1;
        }
        finally
        {
            leave();
        }
    }
    return total;
}
function fromCatch(): number
{
    enter();
    try
    {
        throw new Error('x');
    }
    catch (e)
    {
        return 7;
    }
    finally
    {
        leave();
    }
}
function nested(): number
{
    enter();
    enter();
    try
    {
        try
        {
            return 4;
        }
        finally
        {
            leave();
        }
    }
    finally
    {
        leave();
    }
}
function throwsAfter(): number
{
    // a handler left behind by an early return would catch this throw
    try
    {
        viaReturn(9);
        throw new Error('later');
    }
    catch (e)
    {
        return 5;
    }
}
function lambdaInTry(): number
{
    enter();
    try
    {
        const f = (x: number): number => { return x + 1; };
        return f(1);
    }
    finally
    {
        leave();
    }
}
export function main(): i32
{
    if (lambdaInTry() === 2) puts("lambda");
    if (viaReturn(9) === 2 && viaReturn(0) === 3) puts("return");
    if (viaBreak() === 2) puts("break");
    if (viaContinue() === 3) puts("continue");
    if (fromCatch() === 7) puts("catch");
    if (nested() === 4) puts("nested");
    if (throwsAfter() === 5) puts("handlers");
    if (depth === 0) puts("balanced"); else puts("unbalanced");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'lambda\nreturn\nbreak\ncontinue\ncatch\nnested\nhandlers\nbalanced');
    });
});
