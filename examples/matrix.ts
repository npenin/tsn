// Example: matrix.ts - Another module that exports an 'add' function (different from math.ts)

export function add(scale: i32): i32
{
    // Matrix add operation (simplified - just returns the scale factor for demo)
    return scale * 2;
}

export function transpose(): i32
{
    return 1;
}
