import './support/native-uint8array.js';
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ECMAScriptString } from '../compiler/plugins/ecmascript-base/string.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe('ECMAScriptString Methods', () =>
{
    describe('constructor', () =>
    {
        it('should create string from string input', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.buffer), 'hello');
        });

        it('should create string from Uint8Array input', () =>
        {
            const buffer = new Uint8Array([72, 101, 108, 108, 111]); // "Hello"
            const str = new ECMAScriptString(buffer);
            assert.strictEqual(decoder.decode(str.buffer), 'Hello');
        });

        it('should handle empty strings', () =>
        {
            const str = new ECMAScriptString(encoder.encode(''));
            assert.strictEqual(decoder.decode(str.buffer), '');
            assert.strictEqual(str.length, 0);
        });

        it('should handle strings with special characters', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello\nworld'));
            assert.ok(decoder.decode(str.buffer).includes('\n'));
        });
    });

    describe('length property', () =>
    {
        it('should return correct length for string', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(str.length, 5);
        });

        it('should return 0 for empty string', () =>
        {
            const str = new ECMAScriptString(encoder.encode(''));
            assert.strictEqual(str.length, 0);
        });

        it('should return correct length for long strings', () =>
        {
            const longStr = 'a'.repeat(1000);
            const str = new ECMAScriptString(encoder.encode(longStr));
            assert.strictEqual(str.length, 1000);
        });
    });

    describe('charAt method', () =>
    {
        it('should return character at valid index', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.charAt(0 as u32).buffer), 'h');
            assert.strictEqual(decoder.decode(str.charAt(1 as u32).buffer), 'e');
            assert.strictEqual(decoder.decode(str.charAt(4 as u32).buffer), 'o');
        });

        it('should return empty string for negative index', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.charAt(-1 as u32).buffer), '');
        });

        it('should return empty string for out of bounds index', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.charAt(5 as u32).buffer), '');
            assert.strictEqual(decoder.decode(str.charAt(100 as u32).buffer), '');
        });

        it('should work with single character string', () =>
        {
            const str = new ECMAScriptString(encoder.encode('a'));
            assert.strictEqual(decoder.decode(str.charAt(0 as u32).buffer), 'a');
            assert.strictEqual(decoder.decode(str.charAt(1 as u32).buffer), '');
        });
    });

    describe('slice method', () =>
    {
        it('should return substring with start and end', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(decoder.decode(str.slice(0 as u32, 5 as u32).buffer), 'hello');
            assert.strictEqual(decoder.decode(str.slice(6 as u32, 11 as u32).buffer), 'world');
        });

        it('should return substring with only start', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(decoder.decode(str.slice(6 as u32).buffer), 'world');
        });

        it('should return full string when start is 0', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.slice(0 as u32).buffer), 'hello');
        });

        it('should handle negative start index', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            // slice(-2) should start from length + (-2) = 5 - 2 = 3, giving last 2 chars
            const result = str.slice(-2 as i32);
            assert.strictEqual(decoder.decode(result.buffer), 'lo');
        });

        it('should return empty string for start >= end', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.slice(3 as u32, 3 as u32).buffer), '');
            assert.strictEqual(decoder.decode(str.slice(5 as u32, 3 as u32).buffer), '');
        });

        it('should handle out of bounds end', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.slice(0 as u32, 100 as u32).buffer), 'hello');
        });

        it('should handle undefined end (entire string)', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(decoder.decode(str.slice(0 as u32).buffer), 'hello world');
            assert.strictEqual(decoder.decode(str.slice(6 as u32).buffer), 'world');
        });

        it('should return empty string for empty source', () =>
        {
            const str = new ECMAScriptString(encoder.encode(''));
            assert.strictEqual(decoder.decode(str.slice(0 as u32, 5 as u32).buffer), '');
        });
    });

    describe('concat method', () =>
    {
        it('should concatenate two strings', () =>
        {
            const str1 = new ECMAScriptString(encoder.encode('hello'));
            const str2 = new ECMAScriptString(encoder.encode(' world'));
            assert.strictEqual(decoder.decode(ECMAScriptString.concat(str1, str2).buffer), 'hello world');
        });

        it('should handle empty first string', () =>
        {
            const str1 = new ECMAScriptString(encoder.encode(''));
            const str2 = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(ECMAScriptString.concat(str1, str2).buffer), 'hello');
        });

        it('should handle empty second string', () =>
        {
            const str1 = new ECMAScriptString(encoder.encode('hello'));
            const str2 = new ECMAScriptString(encoder.encode(''));
            assert.strictEqual(decoder.decode(ECMAScriptString.concat(str1, str2).buffer), 'hello');
        });

        it('should handle concatenating two empty strings', () =>
        {
            const str1 = new ECMAScriptString(encoder.encode(''));
            const str2 = new ECMAScriptString(encoder.encode(''));
            assert.strictEqual(decoder.decode(ECMAScriptString.concat(str1, str2).buffer), '');
        });

        it('should concatenate multiple times', () =>
        {
            const str1 = new ECMAScriptString(encoder.encode('a'));
            const str2 = new ECMAScriptString(encoder.encode('b'));
            const str3 = new ECMAScriptString(encoder.encode('c'));
            const first = ECMAScriptString.concat(str1, str2); // returns 'ab'
            const second = ECMAScriptString.concat(str2, str3); // returns 'bc'
            assert.strictEqual(decoder.decode(first.buffer), 'ab');
            assert.strictEqual(decoder.decode(second.buffer), 'bc');
        });

        it('should work with long strings', () =>
        {
            const str1 = new ECMAScriptString(encoder.encode('a'.repeat(500)));
            const str2 = new ECMAScriptString(encoder.encode('b'.repeat(500)));
            const result = ECMAScriptString.concat(str1, str2);
            assert.strictEqual(result.length, 1000);
            assert.ok(result.startsWith(new ECMAScriptString(encoder.encode('a'))));
            assert.ok(result.endsWith(new ECMAScriptString(encoder.encode('b'))));
        });
    });

    describe('toString method', () =>
    {
        it('should convert to string', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.buffer), 'hello');
        });

        it('should work with empty string', () =>
        {
            const str = new ECMAScriptString(encoder.encode(''));
            assert.strictEqual(decoder.decode(str.buffer), '');
        });

        it('should work with special characters', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello\nworld\ttab'));
            assert.strictEqual(decoder.decode(str.buffer), 'hello\nworld\ttab');
        });

        it('should work with numeric character codes', () =>
        {
            const buffer = new Uint8Array([65, 66, 67]); // ABC
            const str = new ECMAScriptString(buffer);
            assert.strictEqual(decoder.decode(str.buffer), 'ABC');
        });
    });

    describe('integration scenarios', () =>
    {
        it('should chain string operations', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            const sliced = str.slice(0 as u32, 5 as u32);
            assert.strictEqual(decoder.decode(sliced.charAt(0 as u32).buffer), 'h');
            assert.strictEqual(decoder.decode(sliced.charAt(4 as u32).buffer), 'o');
        });

        it('should handle immutability correctly', () =>
        {
            const original = new ECMAScriptString(encoder.encode('hello'));
            const sliced = original.slice(0 as u32, 3 as u32);
            assert.strictEqual(decoder.decode(original.buffer), 'hello');
            assert.strictEqual(decoder.decode(sliced.buffer), 'hel');
        });

        it('should work with string building pattern', () =>
        {
            let result = new ECMAScriptString(encoder.encode(''));
            const strs = [
                new ECMAScriptString(encoder.encode('The ')),
                new ECMAScriptString(encoder.encode('quick ')),
                new ECMAScriptString(encoder.encode('brown '))
            ];
            for (const s of strs)
            {
                result = ECMAScriptString.concat(s, result);
            }
            assert.ok(result.includes(new ECMAScriptString(encoder.encode('The '))));
            assert.ok(result.includes(new ECMAScriptString(encoder.encode('quick '))));
            assert.ok(result.includes(new ECMAScriptString(encoder.encode('brown '))));
        });

        it('should handle extracting and querying substrings', () =>
        {
            const str = new ECMAScriptString(encoder.encode('abcdefghij'));
            const middle = str.slice(3 as u32, 7 as u32); // "defg"
            assert.strictEqual(decoder.decode(middle.buffer), 'defg');

            for (let i = 0; i < middle.length; i++)
            {
                assert.ok(decoder.decode(middle.charAt(i as u32).buffer).length > 0);
            }
        });
    });

    describe('edge cases', () =>
    {
        it('should handle very long strings', () =>
        {
            const longStr = 'x'.repeat(10000);
            const str = new ECMAScriptString(encoder.encode(longStr));
            assert.strictEqual(str.length, 10000);
            assert.strictEqual(decoder.decode(str.charAt(0 as u32).buffer), 'x');
            assert.strictEqual(decoder.decode(str.charAt(9999 as u32).buffer), 'x');
            assert.strictEqual(decoder.decode(str.slice(0 as u32, 1 as u32).buffer), 'x');
        });

        it('should handle repeated operations', () =>
        {
            let str = new ECMAScriptString(encoder.encode('abc'));
            for (let i = 0; i < 100; i++)
            {
                const sliced = str.slice(0 as u32, 1 as u32);
                assert.strictEqual(decoder.decode(sliced.buffer), 'a');
            }
        });

        it('should handle null/undefined bytes gracefully', () =>
        {
            // When index is out of bounds, charAt returns empty string
            const str = new ECMAScriptString(encoder.encode('hello'));
            for (let i = 100; i < 150; i++)
            {
                assert.strictEqual(decoder.decode(str.charAt(i as u32).buffer), '');
            }
        });
    });
});
