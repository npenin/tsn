///<reference path="../../../llvm.d.ts" />

'use native';

import { Math } from './number.js'
// ECMAScript-like String class - pure algorithmic implementation (compilable to LLVM)
export class ECMAScriptString
{
    public readonly buffer: Uint8Array;
    private readonly strLength: u32;

    constructor(input: Uint8Array, strLength: u32 = 0 as u32)
    {
        this.buffer = input;
        this.strLength = strLength === 0 as u32 ? this.computeUnicodeLength(this.buffer) as u32 : strLength;
    }

    public get length(): u32
    {
        return this.strLength;
    }

    private computeUnicodeLength(buffer: Uint8Array): u32
    {
        let length = 0 as u32;
        for (let i = 0 as u32; i < buffer.length; i++)
        {
            const byte = buffer[i] ?? 0;
            if (byte === 0)
            {
                break;
            }
            if ((byte & 0xC0) !== 0x80)
                length++;
        }
        return length;
    }

    // Positions in the API count characters (code points), the buffer holds UTF-8 bytes: these two convert.
    /** the byte where character `index` starts; the end of the buffer past the last character */
    private byteOffset(index: u32): u32
    {
        const size = this.buffer.length as u32;
        if (index >= this.strLength)
            return size;
        // ASCII only: characters are bytes
        if (this.strLength === size)
            return index;
        let characters = 0 as u32;
        for (let i = 0 as u32; i < size; i++)
        {
            if (((this.buffer[i] ?? 0) & 0xC0) !== 0x80)
            {
                if (characters === index)
                    return i;
                characters++;
            }
        }
        return size;
    }

    /** the number of characters before byte `offset` */
    private charIndex(offset: u32): u32
    {
        if (this.strLength === (this.buffer.length as u32))
            return offset;
        let characters = 0 as u32;
        for (let i = 0 as u32; i < offset; i++)
        {
            if (((this.buffer[i] ?? 0) & 0xC0) !== 0x80)
                characters++;
        }
        return characters;
    }

    /** whether all the bytes of `needle` are found at byte `offset` */
    private matchesAt(needle: ECMAScriptString, offset: u32): boolean
    {
        const size = needle.buffer.length as u32;
        if (offset + size > (this.buffer.length as u32))
            return false;
        for (let i = 0 as u32; i < size; i++)
        {
            if ((this.buffer[offset + i] ?? 0) !== (needle.buffer[i] ?? 0))
                return false;
        }
        return true;
    }

    /** the bytes from `from` up to `to`, which must be character boundaries */
    private byteRange(from: u32, to: u32): ECMAScriptString
    {
        return new ECMAScriptString(this.buffer.subarray(from, to));
    }

    // the characters from `start` up to `end`; empty when `end` is not after `start`
    private createSubstring(start: u32, end: u32): ECMAScriptString
    {
        const from = this.byteOffset(start);
        const to = this.byteOffset(end);
        return this.byteRange(from, to > from ? to : from);
    }

    private static copyInto(target: Uint8Array, targetStart: u32, source: Uint8Array): void
    {
        for (let i = 0 as u32; i < source.length; i++)
        {
            target[targetStart + i] = source[i] ?? 0;
        }
    }

    charAt(index: u32): ECMAScriptString
    {
        if (index < 0 || index >= this.strLength)
        {
            return new ECMAScriptString(new Uint8Array(0), 0 as u32);
        }
        return this.createSubstring(index, (index + 1) as u32);
    }

    charCodeAt(index: u32): Uint8Array
    {
        if (index < 0 || index >= this.strLength)
        {
            return new Uint8Array(0);
        }

        let charCount = 0 as u32;
        for (let i = 0 as u32; i < this.buffer.length; i++)
        {
            if ((this.buffer[i]! & 0xC0) !== 0x80)
            {
                if (charCount === index)
                {
                    const byteStart = i;
                    while (i < this.buffer.length && (this.buffer[i]! & 0xC0) === 0x80)
                    {
                        i++;
                    }
                    const byteEnd = i;
                    return this.buffer.subarray(byteStart, byteEnd + 1);
                }
                charCount++;
            }
        }

        return new Uint8Array(0);
    }

    // the code point at character `index` (decoded from UTF-8); -1 when out of range (JS: undefined)
    codePointAt(index: number): number
    {
        if (index < 0 || index >= this.strLength)
            return 0 - 1;

        let charCount = 0;
        let i = 0 as u32;
        while (i < this.buffer.length)
        {
            // masked: widening a byte above 127 sign-extends it natively
            const lead = ((this.buffer[i] as u32) & 255) as u32;
            let size = 1 as u32;
            if (lead >= 240) size = 4 as u32;
            else if (lead >= 224) size = 3 as u32;
            else if (lead >= 192) size = 2 as u32;
            if (charCount === index)
            {
                let value = lead as u32;
                if (size === 2) value = (lead & 31) as u32;
                else if (size === 3) value = (lead & 15) as u32;
                else if (size === 4) value = (lead & 7) as u32;
                for (let k = 1 as u32; k < size; k++)
                    value = (value * 64 + ((this.buffer[i + k] as u32) & 63)) as u32;
                return value as number;
            }
            charCount++;
            i = (i + size) as u32;
        }
        return 0 - 1;
    }

    slice(start: u32, end?: u32): ECMAScriptString
    {
        let s = start;
        if (s < 0) s = Math.max(0, this.strLength + s) as u32;
        else s = Math.min(s, this.strLength) as u32;

        let e = end ?? this.strLength;
        if (e < 0) e = Math.max(0, this.strLength + e) as u32;
        else e = Math.min(e, this.strLength) as u32;

        return this.createSubstring(s, e);
    }

    substring(start: u32, end?: u32): ECMAScriptString
    {
        let s = start;
        let e = end ?? this.strLength;

        if (s < 0) s = 0 as u32;
        if (e < 0) e = 0 as u32;
        if (s > this.strLength) s = this.strLength;
        if (e > this.strLength) e = this.strLength;

        // substring swaps if start > end
        const from = s < e ? s : e;
        const to = s < e ? e : s;

        return this.createSubstring(from, to);
    }

    concat(...others: ECMAScriptString[]): ECMAScriptString
    {
        return ECMAScriptString.concat(this, ...others);
    }

    /** `if (s)`: neither absent nor empty */
    static __truthy(value: ECMAScriptString): boolean
    {
        return value !== undefined && value.length > 0;
    }

    /** `a === b`: value equality (what `===` on strings lowers to). */
    static equals(left: ECMAScriptString, right: ECMAScriptString): boolean
    {
        // an optional string (`string | undefined`) compared to `undefined` also lands here
        if (left === undefined)
            return right === undefined;
        if (right === undefined)
            return false;
        return left.matches(right);
    }

    /** `a !== b` */
    static notEquals(left: ECMAScriptString, right: ECMAScriptString): boolean
    {
        if (left === undefined)
            return right !== undefined;
        if (right === undefined)
            return true;
        return !left.matches(right);
    }

    /** the order of the default `sort()`: by code point (UTF-8 bytes keep it) */
    static compare(left: ECMAScriptString, right: ECMAScriptString): number
    {
        const a = left.buffer;
        const b = right.buffer;
        for (let i = 0 as u32; i < a.length && i < b.length; i++)
        {
            const x = a[i] ?? 0;
            const y = b[i] ?? 0;
            if (x !== y)
                return x < y ? -1 : 1;
        }
        return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
    }

    static concat(...others: ECMAScriptString[]): ECMAScriptString
    {
        if (others.length === 0)
        {
            return new ECMAScriptString(new Uint8Array(0), 0 as u32);
        }

        // Bytes (UTF-8) and characters are counted separately: the buffer is sized in bytes.
        let totalBytes = 0 as u32;
        let totalLength = 0 as u32;

        // an absent operand (`"x" + undefined`) reads as the text `undefined`, like in JavaScript
        const parts: ECMAScriptString[] = [];
        for (const other of others)
        {
            if (other === undefined)
                parts.push("undefined" as unknown as ECMAScriptString);
            else
                parts.push(other);
        }

        for (const other of parts)
        {
            totalBytes = totalBytes + other.buffer.length as u32;
            totalLength = totalLength + other.strLength as u32;
        }

        const result = new Uint8Array(totalBytes);
        let writeIndex = 0 as u32;

        for (const value of parts)
        {
            ECMAScriptString.copyInto(result, writeIndex, value.buffer);
            writeIndex = writeIndex + value.buffer.length as u32;
        }

        return new ECMAScriptString(result, totalLength);
    }

    // Pure algorithmic indexOf - compilable to LLVM
    // UTF-8 is self-synchronizing: a byte match is always on a character boundary
    indexOf(needle: ECMAScriptString, fromIndex: u32 = 0 as u32): u32
    {
        let startPos = fromIndex;
        if (startPos < 0) startPos = 0 as u32;
        if (startPos > this.strLength) startPos = this.strLength;

        const size = this.buffer.length as u32;
        const needleSize = needle.buffer.length as u32;
        if (needleSize === 0) return startPos as unknown as u32;

        for (let i = this.byteOffset(startPos); i + needleSize <= size; i++)
        {
            if (this.matchesAt(needle, i)) return this.charIndex(i);
        }
        return -1 as u32;
    }

    // Pure algorithmic lastIndexOf - compilable to LLVM
    lastIndexOf(searchString: ECMAScriptString, fromIndex: u32 = this.strLength): u32
    {
        const size = this.buffer.length as u32;
        const needleSize = searchString.buffer.length as u32;
        if (needleSize === 0) return Math.min(fromIndex, this.strLength) as u32;

        if (needleSize > size) return -1 as u32;
        const startPos = Math.min(this.byteOffset(fromIndex), size - needleSize) as u32;
        // `i` is unsigned: count `k = i + 1` down to 1 instead of testing `i >= 0`
        for (let k = (startPos + 1) as u32; k > 0; k--)
        {
            const i = (k - 1) as u32;
            if (this.matchesAt(searchString, i)) return this.charIndex(i);
        }
        return -1 as u32;
    }

    // Pure algorithmic includes - compilable to LLVM
    includes(searchString: ECMAScriptString, position: u32 = 0 as u32): boolean
    {
        return this.indexOf(searchString, position) !== -1;
    }

    // Pure algorithmic startsWith - compilable to LLVM
    startsWith(searchString: ECMAScriptString, position: u32 = 0 as u32): boolean
    {
        let pos = position;
        if (pos < 0) pos = 0 as u32;
        if (pos > this.strLength) return searchString.buffer.length === 0;

        return this.matchesAt(searchString, this.byteOffset(pos));
    }

    // Pure algorithmic endsWith - compilable to LLVM
    endsWith(searchString: ECMAScriptString, endPosition: u32 = this.strLength): boolean
    {
        const end = this.byteOffset(Math.min(endPosition, this.strLength) as u32);
        const size = searchString.buffer.length as u32;

        if (end < size) return false;

        return this.matchesAt(searchString, (end - size) as u32);
    }

    // Pure algorithmic repeat - compilable to LLVM
    repeat(count: u32): ECMAScriptString
    {
        if (count === 0)
        {
            return new ECMAScriptString(new Uint8Array(0), 0 as u32);
        }

        const size = this.buffer.length as u32;
        const result = new Uint8Array((size * count) as u32);
        for (let i = 0 as u32; i < count; i++)
        {
            ECMAScriptString.copyInto(result, (i * size) as u32, this.buffer);
        }
        return new ECMAScriptString(result, (this.strLength * count) as u32);
    }

    // Pure algorithmic toLowerCase - compilable to LLVM
    toLowerCase(): ECMAScriptString
    {
        // only ASCII letters change case; the bytes of other characters are copied
        const result = new Uint8Array(this.buffer.length as u32);
        for (let i = 0 as u32; i < this.buffer.length; i++)
        {
            const code = this.buffer[i];
            const byte = code !== undefined ? code : 0;
            // A-Z are 65-90, convert to a-z (97-122)
            if (byte >= 65 && byte <= 90)
            {
                result[i] = byte + 32;
            } else
            {
                result[i] = byte;
            }
        }
        return new ECMAScriptString(result, this.strLength);
    }

    // Pure algorithmic toUpperCase - compilable to LLVM
    toUpperCase(): ECMAScriptString
    {
        // only ASCII letters change case; the bytes of other characters are copied
        const result = new Uint8Array(this.buffer.length as u32);
        for (let i = 0 as u32; i < this.buffer.length; i++)
        {
            const byte = this.buffer[i] ?? 0;
            // a-z are 97-122, convert to A-Z (65-90)
            if (byte >= 97 && byte <= 122)
            {
                result[i] = byte - 32;
            } else
            {
                result[i] = byte;
            }
        }
        return new ECMAScriptString(result, this.strLength);
    }

    // Pure algorithmic trim - compilable to LLVM
    toString(): ECMAScriptString
    {
        return this;
    }

    trim(): ECMAScriptString
    {
        return this.trimStart().trimEnd();
    }

    // Pure algorithmic trimStart - compilable to LLVM
    trimStart(): ECMAScriptString
    {
        // whitespace is ASCII, so bytes can be tested one by one
        const size = this.buffer.length as u32;
        let start = 0 as u32;
        while (start < size && this.isWhitespace(this.buffer[start] ?? 0))
        {
            start++;
        }
        return this.byteRange(start, size);
    }

    // Pure algorithmic trimEnd - compilable to LLVM
    trimEnd(): ECMAScriptString
    {
        let end = this.buffer.length as u32;
        while (end > 0 && this.isWhitespace(this.buffer[end - 1] ?? 0))
        {
            end--;
        }
        return this.byteRange(0 as u32, end);
    }

    // Check if byte is whitespace - compilable to LLVM
    private isWhitespace(code: number): boolean
    {
        return code === 32 || code === 9 || code === 10 || code === 13; // space, tab, LF, CR
    }

    // Pure algorithmic split - compilable to LLVM
    split(separator?: ECMAScriptString, limit?: u32): ECMAScriptString[]
    {
        if (separator === undefined)
        {
            return [this];
        }

        if (separator.buffer.length === 0)
        {
            const result: ECMAScriptString[] = [];
            for (let i = 0 as u32; i < this.strLength; i++)
            {
                result.push(this.at(i));
                if (limit !== (-1 as u32) && (result.length as u32) >= (limit as u32))
                {
                    break;
                }
            }
            return result;
        }

        const result: ECMAScriptString[] = [];
        const size = this.buffer.length as u32;
        const sepSize = separator.buffer.length as u32;
        let currentStart = 0 as u32;

        for (let i = 0 as u32; i + sepSize <= size; i++)
        {
            if (this.matchesAt(separator, i))
            {
                const part = this.byteRange(currentStart, i);
                result.push(part);
                i = (i + sepSize - 1) as u32;
                currentStart = i + 1 as u32;

                if (limit !== (-1 as u32) && result.length as u32 >= (limit as u32))
                {
                    return result;
                }
            }
        }

        const lastPart = this.byteRange(currentStart, size);
        result.push(lastPart);

        if (limit !== (-1 as u32) && (result.length as u32) > (limit as u32))
        {
            const limited: ECMAScriptString[] = [];
            for (let i = 0 as u32; i < (limit as u32); i++)
                limited.push(result[i] as ECMAScriptString);
            return limited;
        }
        return result;
    }
    matches(arg0: ECMAScriptString): boolean
    {
        return this.buffer.length === arg0.buffer.length && this.matchesAt(arg0, 0 as u32);
    }

    // Pure algorithmic padStart - compilable to LLVM
    padStart(targetLength: u32, padString: ECMAScriptString): ECMAScriptString
    {
        if (targetLength <= this.strLength || padString.strLength === 0)
        {
            return this;
        }

        return ECMAScriptString.concat(this.padding((targetLength - this.strLength) as u32, padString), this);
    }

    // Pure algorithmic padEnd - compilable to LLVM
    padEnd(targetLength: u32, padString: ECMAScriptString): ECMAScriptString
    {
        if (targetLength <= this.strLength || padString.strLength === 0)
        {
            return this;
        }

        return ECMAScriptString.concat(this, this.padding((targetLength - this.strLength) as u32, padString));
    }

    /** `length` characters made of `padString` repeated, the last copy cut short */
    private padding(length: u32, padString: ECMAScriptString): ECMAScriptString
    {
        let count = 1 as u32;
        while (count * padString.strLength < length)
            count++;
        return padString.repeat(count).substring(0 as u32, length);
    }

    // Modern at() method - compilable to LLVM
    at(index: u32): ECMAScriptString
    {
        if (index < 0)
        {
            return this.charAt((this.strLength + index) as u32);
        }
        return this.charAt(index);
    }

    // Pure algorithmic replace (first occurrence) - compilable to LLVM
    replace(searchValue: ECMAScriptString, replaceValue: ECMAScriptString): ECMAScriptString
    {
        const index = this.indexOf(searchValue);
        if (index === -1)
        {
            return this;
        }

        const before = this.createSubstring(0 as u32, index as unknown as u32);
        const after = this.createSubstring(index + searchValue.strLength as u32, this.strLength);

        return ECMAScriptString.concat(before, replaceValue, after);
    }

    // Pure algorithmic replaceAll - compilable to LLVM
    replaceAll(searchValue: ECMAScriptString, replaceValue: ECMAScriptString): ECMAScriptString
    {
        if (searchValue.strLength === 0)
        {
            return this;
        }

        const parts = this.split(searchValue);
        if (parts.length === 0)
        {
            return new ECMAScriptString(new Uint8Array(0), 0 as u32);
        }

        let result = parts[0]!;
        for (let i = 1 as u32; i < (parts.length as u32); i++)
        {
            result = ECMAScriptString.concat(result, replaceValue, parts[i]!);
        }

        return result;
    }
}