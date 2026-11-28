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

    // Create substring from buffer, compilable to LLVM
    private createSubstring(start: u32, end: u32): ECMAScriptString
    {
        let byteStart = 0 as u32;
        let charCount = 0 as u32;

        while (byteStart < this.buffer.length && charCount < start)
        {
            if ((this.buffer[byteStart]! & 0xC0) !== 0x80)
                charCount++;
            byteStart++;
        }

        let byteEnd = byteStart;
        charCount = 0 as u32;
        const length = end - start;
        while (byteEnd < this.buffer.length && charCount < length)
        {
            if ((this.buffer[byteEnd]! & 0xC0) !== 0x80)
                charCount++;
            byteEnd++;
        }

        return new ECMAScriptString(this.buffer.subarray(byteStart, byteEnd), charCount);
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
        const bytes = new Uint8Array(1 as u32);
        bytes[0] = this.buffer[index] ?? 0;
        return new ECMAScriptString(bytes, 1 as u32);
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
            const lead = this.buffer[i] as u32;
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

        return new ECMAScriptString(this.buffer.slice(from, to));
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
    indexOf(needle: ECMAScriptString, fromIndex: u32 = 0 as u32): u32
    {
        const searchLen = needle.strLength;
        let startPos = fromIndex;
        if (startPos < 0) startPos = 0 as u32;
        if (startPos > this.strLength) startPos = this.strLength;

        if (searchLen === 0) return startPos as unknown as u32;
        if (searchLen > this.strLength) return -1 as u32;

        for (let i = startPos; i <= this.strLength - searchLen; i++)
        {
            let match = true;
            for (let j = 0 as u32; j < searchLen; j++)
            {
                const bufByte = this.buffer[i + j] ?? 0;
                if (bufByte !== needle.buffer[j])
                {
                    match = false;
                    break;
                }
            }
            if (match) return i as unknown as u32;
        }
        return -1 as u32;
    }

    // Pure algorithmic lastIndexOf - compilable to LLVM
    lastIndexOf(searchString: ECMAScriptString, fromIndex: u32 = this.strLength): u32
    {
        const searchLen = searchString.strLength;
        let startPos = Math.min(fromIndex, this.strLength - searchLen) as u32;

        if (searchLen === 0) return Math.min(fromIndex, this.strLength) as u32;

        if (searchLen > this.strLength) return -1 as u32;
        // `i` is unsigned: count `k = i + 1` down to 1 instead of testing `i >= 0`
        for (let k = (startPos + 1) as u32; k > 0; k--)
        {
            const i = (k - 1) as u32;
            let match = true;
            for (let j = 0 as u32; j < searchLen; j++)
            {
                const bufByte = this.buffer[i + j] ?? 0;
                if (bufByte !== searchString.buffer[j])
                {
                    match = false;
                    break;
                }
            }
            if (match) return i;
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
        const searchLen = searchString.strLength;

        if (pos + searchLen > this.strLength) return false;

        for (let i = 0 as u32; i < searchLen; i++)
        {
            const bufByte = this.buffer[pos + i] ?? 0;
            if (bufByte !== searchString.buffer[i])
            {
                return false;
            }
        }
        return true;
    }

    // Pure algorithmic endsWith - compilable to LLVM
    endsWith(searchString: ECMAScriptString, endPosition: u32 = this.strLength): boolean
    {
        const pos = Math.min(endPosition, this.strLength) as u32;
        const searchLen = searchString.strLength;

        if (pos < searchLen) return false;

        for (let i = 0 as u32; i < searchLen; i++)
        {
            const bufByte = this.buffer[pos - searchLen + i] ?? 0;
            if (bufByte !== searchString.buffer[i])
            {
                return false;
            }
        }
        return true;
    }

    // Pure algorithmic repeat - compilable to LLVM
    repeat(count: u32): ECMAScriptString
    {
        if (count === 0)
        {
            return new ECMAScriptString(new Uint8Array(0), 0 as u32);
        }

        const result = new ECMAScriptString(new Uint8Array((this.buffer.length as u32) * count));
        for (let i = 0 as u32; i < count; i++)
        {
            for (let j = 0 as u32; j < this.strLength; j++)
            {
                result.buffer[i * this.strLength + j] = this.buffer[j] as u8;
            }
        }
        return result;
    }

    // Pure algorithmic toLowerCase - compilable to LLVM
    toLowerCase(): ECMAScriptString
    {
        const result = new Uint8Array(this.strLength);
        for (let i = 0 as u32; i < this.strLength; i++)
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
        const result = new Uint8Array(this.strLength);
        for (let i = 0 as u32; i < this.strLength; i++)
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
        let start = 0 as u32;
        while (start < this.strLength)
        {
            const byte = this.buffer[start] ?? 0;
            if (!this.isWhitespace(byte))
            {
                break;
            }
            start++;
        }
        return this.createSubstring(start, this.strLength);
    }

    // Pure algorithmic trimEnd - compilable to LLVM
    trimEnd(): ECMAScriptString
    {
        let end = this.strLength;
        while (end > 0)
        {
            const byte = this.buffer[end - 1] ?? 0;
            if (!this.isWhitespace(byte))
            {
                break;
            }
            end--;
        }
        return this.createSubstring(0 as u32, end);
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

        if (separator.matches(new ECMAScriptString(new Uint8Array(0), 0 as u32)))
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
        const sepLen = separator.strLength;
        let currentStart = 0 as u32;

        for (let i = 0 as u32; i <= this.strLength - sepLen; i++)
        {
            let match = true;
            for (let j = 0 as u32; j < sepLen; j++)
            {
                const bufByte = this.buffer[i + j] ?? 0;
                if (bufByte !== separator.buffer[j])
                {
                    match = false;
                    break;
                }
            }

            if (match)
            {
                const part = this.createSubstring(currentStart, i);
                result.push(part);
                i = (i + sepLen - 1) as u32;
                currentStart = i + 1 as u32;

                if (limit !== (-1 as u32) && result.length as u32 >= (limit as u32))
                {
                    return result;
                }
            }
        }

        const lastPart = this.createSubstring(currentStart, this.strLength);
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
        if (this.strLength !== arg0.strLength)
        {
            return false;
        }
        for (let i = 0 as u32; i < this.strLength; i++)
        {
            const byteA = this.buffer[i] ?? 0;
            const byteB = arg0.buffer[i] ?? 0;
            if (byteA !== byteB)
            {
                return false;
            }
        }
        return true;
    }

    // Pure algorithmic padStart - compilable to LLVM
    padStart(targetLength: u32, padString: ECMAScriptString): ECMAScriptString
    {
        if (targetLength <= this.strLength || padString.strLength === 0)
        {
            return this;
        }

        const padLen = targetLength - this.strLength;
        const result = new ECMAScriptString(new Uint8Array(targetLength), targetLength);

        ECMAScriptString.copyInto(result.buffer, padLen as u32, this.buffer);

        for (let i = 0 as u32; i < padLen;)
        {
            ECMAScriptString.copyInto(result.buffer, i, padString.buffer);
            i = i + padString.strLength as u32;
        }

        return result;
    }

    // Pure algorithmic padEnd - compilable to LLVM
    padEnd(targetLength: u32, padString: ECMAScriptString): ECMAScriptString
    {
        if (targetLength <= this.strLength || padString.strLength === 0)
        {
            return this;
        }
        // targetLength = targetLength - targetLength % padString.strLength as u32;

        const padLen = targetLength - this.strLength; // - (padString.strLength % targetLength);
        const result = new ECMAScriptString(new Uint8Array(targetLength), targetLength);
        ECMAScriptString.copyInto(result.buffer, 0 as u32, this.buffer);

        for (let i = this.strLength as u32; i < targetLength;)
        {
            ECMAScriptString.copyInto(result.buffer, i, padString.buffer);
            i = i + padString.strLength as u32;
        }

        return result;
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

        if (searchValue.strLength === replaceValue.strLength)
        {
            const resultBuffer = new Uint8Array(this.buffer.length);
            ECMAScriptString.copyInto(resultBuffer, 0 as u32, this.buffer);
            ECMAScriptString.copyInto(resultBuffer, index as unknown as u32, replaceValue.buffer);
            return new ECMAScriptString(resultBuffer, this.strLength);
        }

        const before = this.createSubstring(0 as u32, index as unknown as u32);
        const after = this.createSubstring(index + searchValue.strLength as u32, this.strLength);

        return before.concat(replaceValue, after);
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
            result = result.concat(replaceValue, parts[i]!);
        }

        return result;
    }
}