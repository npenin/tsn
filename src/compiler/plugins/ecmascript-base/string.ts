///<reference path="../../../llvm.d.ts" />

import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import { ExpressionType, type CallExpression, type ExpressionLite } from "../../../parser/expressions/index.js";
import type { PipelineContext } from "../../../pipeline/types.js";
import type { TypeInferenceContext } from "../../semantic/index.js";
import type { FunctionType, Operator, Type } from "../../semantic/plugins/type-inference/_types.js";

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
        for (let i = 0; i < buffer.length; i++)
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
        let byteStart = 0;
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

    private copyInto(target: Uint8Array, targetStart: u32, source: Uint8Array)
    {
        for (let i = 0; i < source.length; i++)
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
        const code = this.buffer[index] ?? 0;
        return new ECMAScriptString(new Uint8Array([code]), 1 as u32);
    }

    charCodeAt(index: u32): Uint8Array
    {
        if (index < 0 || index >= this.strLength)
        {
            return new Uint8Array(0);
        }

        let charCount = 0 as u32;
        for (let i = 0; i < this.buffer.length; i++)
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
        let e = end === undefined ? this.strLength : end;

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
        let totalLength = this.length as u32;
        const normalized: ECMAScriptString[] = [];

        for (const other of others)
        {
            normalized.push(other);
            totalLength = totalLength + other.length as u32;
        }

        const result = new Uint8Array(totalLength);
        let writeIndex = 0 as u32;

        this.copyInto(result, writeIndex, this.buffer);
        writeIndex = writeIndex + this.length as u32;

        for (const value of normalized)
        {
            this.copyInto(result, writeIndex, value.buffer);
            writeIndex = writeIndex + value.length as u32;
        }

        return new ECMAScriptString(result, totalLength);
    }

    static concat(...others: ECMAScriptString[]): ECMAScriptString
    {
        if (others.length === 0)
        {
            return new ECMAScriptString(new Uint8Array(0), 0 as u32);
        }

        let result = others[0]!;
        for (let i = 1; i < others.length; i++)
        {
            result = result.concat(others[i]!);
        }
        return result;
    }

    // Pure algorithmic indexOf - compilable to LLVM
    indexOf(needle: ECMAScriptString, fromIndex: u32 = 0 as u32): u32
    {
        const searchLen = needle.length;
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
        const searchLen = searchString.length;
        let startPos = Math.min(fromIndex, this.strLength - searchLen) as u32;

        if (searchLen === 0) return Math.min(fromIndex, this.strLength) as u32;

        for (let i = startPos; i >= 0; i--)
        {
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
        const searchLen = searchString.length;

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
        const searchLen = searchString.length;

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
        if (count < 0 || !isFinite(count) || count === 0)
        {
            return new ECMAScriptString(new Uint8Array(0), 0 as u32);
        }

        const result = new ECMAScriptString(new Uint8Array((this.buffer.length as u32) * count));
        for (let i = 0; i < count; i++)
        {
            for (let j = 0; j < this.strLength; j++)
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
        for (let i = 0; i < this.strLength; i++)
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
        for (let i = 0; i < this.strLength; i++)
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
                if (limit !== undefined && (result.length as u32) >= limit)
                {
                    break;
                }
            }
            return result;
        }

        const result: ECMAScriptString[] = [];
        const sepLen = separator.length;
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

                if (limit !== undefined && result.length as u32 >= limit)
                {
                    return result;
                }
            }
        }

        const lastPart = this.createSubstring(currentStart, this.strLength);
        result.push(lastPart);

        return limit === undefined ? result : result.slice(0, limit);
    }
    matches(arg0: ECMAScriptString): boolean
    {
        if (this.strLength !== arg0.length)
        {
            return false;
        }
        for (let i = 0; i < this.strLength; i++)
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
        if (targetLength <= this.strLength || padString.length === 0)
        {
            return this;
        }

        const padLen = targetLength - this.strLength;
        const result = new ECMAScriptString(new Uint8Array(targetLength), targetLength);

        this.copyInto(result.buffer, padLen as u32, this.buffer);

        for (let i = 0 as u32; i < padLen;)
        {
            this.copyInto(result.buffer, i, padString.buffer);
            i = i + padString.length as u32;
        }

        return result;
    }

    // Pure algorithmic padEnd - compilable to LLVM
    padEnd(targetLength: u32, padString: ECMAScriptString): ECMAScriptString
    {
        if (targetLength <= this.strLength || padString.length === 0)
        {
            return this;
        }
        // targetLength = targetLength - targetLength % padString.length as u32;

        const padLen = targetLength - this.strLength; // - (padString.length % targetLength);
        const result = new ECMAScriptString(new Uint8Array(targetLength), targetLength);
        this.copyInto(result.buffer, 0 as u32, this.buffer);

        for (let i = this.strLength as u32; i < targetLength;)
        {
            this.copyInto(result.buffer, i, padString.buffer);
            i = i + padString.length as u32;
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

        if (searchValue.length === replaceValue.length)
        {
            const resultBuffer = new Uint8Array(this.buffer);
            this.copyInto(resultBuffer, index as unknown as u32, replaceValue.buffer);
            return new ECMAScriptString(resultBuffer, this.strLength);
        }

        const before = this.createSubstring(0 as u32, index as unknown as u32);
        const after = this.createSubstring(index + searchValue.length as u32, this.strLength);

        return before.concat(replaceValue, after);
    }

    // Pure algorithmic replaceAll - compilable to LLVM
    replaceAll(searchValue: ECMAScriptString, replaceValue: ECMAScriptString): ECMAScriptString
    {
        if (searchValue.length === 0)
        {
            return this;
        }

        const parts = this.split(searchValue);
        if (parts.length === 0)
        {
            return new ECMAScriptString(new Uint8Array(0), 0 as u32);
        }

        let result = parts[0]!;
        for (let i = 1; i < parts.length; i++)
        {
            result = result.concat(replaceValue, parts[i]!);
        }

        return result;
    }
}


const binaryStringFunction = {
    kind: 'function',
    parameters: [
        { name: 'left', rest: false, optional: false, type: { kind: 'primitive', name: 'string' } },
        { name: 'right', rest: false, optional: false, type: { kind: 'primitive', name: 'any' } },
    ],
    returnType: { kind: 'primitive', name: 'string' }
} satisfies FunctionType<LLVMIRType>;

export const operators: Operator<any, ExpressionLite>[] = [
    {
        ...binaryStringFunction,
        operator: '+',
        follow: /(?!\+)/,
        type: 'infix',
        associative: true,
        commutative: false,
        distributive: false,
        precedence: 60,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
        replace(_context, left: ExpressionLite, right: ExpressionLite)
        {
            return {
                type: ExpressionType.CallExpression,
                arguments: [left, right],
                optional: false,
                source: { type: ExpressionType.ConstantExpression, value: ECMAScriptString },
                method: {
                    type: ExpressionType.ConstantExpression,
                    value: 'concat'
                }
            } as CallExpression<any, any>;
        }
    },
    {
        kind: 'function',
        type: 'implicit',
        parameters: [
            { name: 'this', rest: false, optional: false, type: { kind: 'primitive', name: 'string' } },
        ],
        returnType: { kind: 'native', native: 'cstring' },
        operator: '<>',
        precedence: 0,
        parsingModes: ['expressions']
    },
    {
        kind: 'function',
        type: 'implicit',
        parameters: [
            { name: 'this', rest: false, optional: false, type: { kind: 'native', native: 'cstring' } },
        ],
        returnType: { kind: 'primitive', name: 'string' },
        operator: '<>',
        precedence: 0,
        parsingModes: ['expressions']
    },
];