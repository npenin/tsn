///<reference path="../../../llvm.d.ts" />

'use native';

import { calloc } from 'std:libc';

export class Uint8Array
{
    public length: u32;
    private data: ptr;

    constructor(length: u32 = 0 as u32)
    {
        this.length = length;
        this.data = calloc(length, 1 as u32);
    }

    get(index: u32): u8
    {
        if (index >= this.length)
            return 0 as u8;
        return this.data[index] as u8;
    }

    set(index: u32, value: u8): void
    {
        if (index >= this.length)
            return;
        this.data[index] = value;
    }

    subarray(start: u32 = 0 as u32, end?: u32): Uint8Array
    {
        const from = start < this.length ? start : this.length;
        const requestedEnd = end ?? this.length;
        const to = requestedEnd < this.length ? requestedEnd : this.length;
        const resultLength = (to > from ? to - from : 0) as u32;
        const result = new Uint8Array(resultLength);
        for (let index = 0 as u32; index < resultLength; index++)
        {
            result.set(index as u32, this.get((from + index) as u32));
        }
        return result;
    }

    slice(start: u32 = 0 as u32, end?: u32): Uint8Array
    {
        return this.subarray(start, end);
    }
}
