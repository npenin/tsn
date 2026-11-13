// Runtime `Math` helpers (compiled to LLVM alongside the string runtime).
// Written as a class with static methods because object literals with methods
// are not supported by the LLVM emitter yet.
'use native';

export class Math
{
    static min(a: number, b: number): number
    {
        return a < b ? a : b;
    }

    static max(a: number, b: number): number
    {
        return a > b ? a : b;
    }
}
