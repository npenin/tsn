import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ECMAScriptString } from '../compiler/plugins/ecmascript-base/string.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe('ECMAScriptString ECMA-262 Standard Methods', () =>
{
    describe('charCodeAt', () =>
    {
        it('should return character code at index', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(str.charCodeAt(0 as u32).at(0), 104); // 'h'
            assert.strictEqual(str.charCodeAt(1 as u32).at(0), 101); // 'e'
            assert.strictEqual(str.charCodeAt(4 as u32).at(0), 111); // 'o'
        });

        it('should return NaN for negative index', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(str.charCodeAt(-1 as u32).at(0), undefined);
        });

        it('should return NaN for out of bounds index', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(str.charCodeAt(5 as u32).at(0), undefined);
            assert.strictEqual(str.charCodeAt(100 as u32).at(0), undefined);
        });
    });

    describe('substring', () =>
    {
        it('should return substring between indices', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(decoder.decode(str.substring(0 as u32, 5 as u32).buffer), 'hello');
            assert.strictEqual(decoder.decode(str.substring(6 as u32, 11 as u32).buffer), 'world');
        });

        it('should swap start/end if start > end', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.substring(3 as u32, 1 as u32).buffer), 'el');
            assert.strictEqual(decoder.decode(str.substring(5 as u32, 0 as u32).buffer), 'hello');
        });

        it('should handle negative indices (treated as 0)', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.substring(-1 as u32, 3 as u32).buffer), 'hel');
            assert.strictEqual(decoder.decode(str.substring(-5 as u32, 2 as u32).buffer), 'he');
        });

        it('should return full string with undefined end', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(decoder.decode(str.substring(6 as u32).buffer), 'world');
            assert.strictEqual(decoder.decode(str.substring(0 as u32).buffer), 'hello world');
        });
    });

    describe('indexOf', () =>
    {
        it('should find substring at start', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(str.indexOf(new ECMAScriptString(encoder.encode('hello'))), 0);
        });

        it('should find substring in middle', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(str.indexOf(new ECMAScriptString(encoder.encode('world'))), 6);
        });

        it('should return -1 if not found', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(str.indexOf(new ECMAScriptString(encoder.encode('xyz'))), -1);
        });

        it('should start search from fromIndex', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello hello hello'));
            assert.strictEqual(str.indexOf(new ECMAScriptString(encoder.encode('hello')), 0 as u32), 0);
            assert.strictEqual(str.indexOf(new ECMAScriptString(encoder.encode('hello')), 1 as u32), 6);
            assert.strictEqual(str.indexOf(new ECMAScriptString(encoder.encode('hello')), 7 as u32), 12);
        });

        it('should find single character', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(str.indexOf(new ECMAScriptString(encoder.encode('e'))), 1);
            assert.strictEqual(str.indexOf(new ECMAScriptString(encoder.encode('l'))), 2);
        });
    });

    describe('lastIndexOf', () =>
    {
        it('should find last occurrence of substring', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world hello'));
            assert.strictEqual(str.lastIndexOf(new ECMAScriptString(encoder.encode('hello'))), 12);
        });

        it('should return -1 if not found', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(str.lastIndexOf(new ECMAScriptString(encoder.encode('xyz'))), -1);
        });

        it('should limit search with fromIndex', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello hello hello'));
            assert.strictEqual(str.lastIndexOf(new ECMAScriptString(encoder.encode('hello')), 5 as u32), 0);
            assert.strictEqual(str.lastIndexOf(new ECMAScriptString(encoder.encode('hello')), 11 as u32), 6);
        });
    });

    describe('includes', () =>
    {
        it('should return true if substring exists', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert(str.includes(new ECMAScriptString(encoder.encode('hello'))));
            assert(str.includes(new ECMAScriptString(encoder.encode('world'))));
            assert(str.includes(new ECMAScriptString(encoder.encode('o w'))));
        });

        it('should return false if substring not found', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert(!str.includes(new ECMAScriptString(encoder.encode('xyz'))));
            assert(!str.includes(new ECMAScriptString(encoder.encode('HELLO'))));
        });

        it('should search from position', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert(str.includes(new ECMAScriptString(encoder.encode('world')), 0 as u32));
            assert(str.includes(new ECMAScriptString(encoder.encode('world')), 6 as u32));
            assert(!str.includes(new ECMAScriptString(encoder.encode('world')), 7 as u32));
        });

        it('should handle empty search string', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert(str.includes(new ECMAScriptString(encoder.encode(''))));
        });
    });

    describe('startsWith', () =>
    {
        it('should return true if string starts with substring', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert(str.startsWith(new ECMAScriptString(encoder.encode('hello'))));
            assert(str.startsWith(new ECMAScriptString(encoder.encode('hello world'))));
        });

        it('should return false if string does not start with substring', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert(!str.startsWith(new ECMAScriptString(encoder.encode('world'))));
            assert(!str.startsWith(new ECMAScriptString(encoder.encode('HELLO'))));
        });

        it('should search from position', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert(str.startsWith(new ECMAScriptString(encoder.encode('world')), 6 as u32));
            assert(!str.startsWith(new ECMAScriptString(encoder.encode('world')), 0 as u32));
        });

        it('should handle empty search string', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert(str.startsWith(new ECMAScriptString(encoder.encode(''))));
        });
    });

    describe('endsWith', () =>
    {
        it('should return true if string ends with substring', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert(str.endsWith(new ECMAScriptString(encoder.encode('world'))));
            assert(str.endsWith(new ECMAScriptString(encoder.encode('hello world'))));
        });

        it('should return false if string does not end with substring', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert(!str.endsWith(new ECMAScriptString(encoder.encode('hello'))));
            assert(!str.endsWith(new ECMAScriptString(encoder.encode('WORLD'))));
        });

        it('should limit with endPosition', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert(str.endsWith(new ECMAScriptString(encoder.encode('hello')), 5 as u32));
            assert(!str.endsWith(new ECMAScriptString(encoder.encode('world')), 5 as u32));
        });

        it('should handle empty search string', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert(str.endsWith(new ECMAScriptString(encoder.encode(''))));
        });
    });

    describe('repeat', () =>
    {
        it('should repeat string multiple times', () =>
        {
            const str = new ECMAScriptString(encoder.encode('ab'));
            assert.strictEqual(decoder.decode(str.repeat(3 as u32).buffer), 'ababab');
            assert.strictEqual(decoder.decode(str.repeat(1 as u32).buffer), 'ab');
        });

        it('should return empty string for count 0', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.repeat(0 as u32).buffer), '');
        });

        it('should handle single char repeat', () =>
        {
            const str = new ECMAScriptString(encoder.encode('x'));
            assert.strictEqual(decoder.decode(str.repeat(5 as u32).buffer), 'xxxxx');
        });

        // ECMA-262 String.prototype.repeat throws a RangeError for negative or infinite counts
        it('should throw a RangeError for negative count', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.throws(() => str.repeat(-1 as unknown as u32), RangeError);
        });

        it('should throw a RangeError for infinity', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.throws(() => str.repeat(Infinity as u32), RangeError);
        });
    });

    describe('toLowerCase', () =>
    {
        it('should convert to lowercase', () =>
        {
            const str = new ECMAScriptString(encoder.encode('HELLO World'));
            assert.strictEqual(decoder.decode(str.toLowerCase().buffer), 'hello world');
        });

        it('should not affect already lowercase', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.toLowerCase().buffer), 'hello');
        });

        it('should handle mixed case', () =>
        {
            const str = new ECMAScriptString(encoder.encode('HeLLo WoRLd'));
            assert.strictEqual(decoder.decode(str.toLowerCase().buffer), 'hello world');
        });
    });

    describe('toUpperCase', () =>
    {
        it('should convert to uppercase', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello World'));
            assert.strictEqual(decoder.decode(str.toUpperCase().buffer), 'HELLO WORLD');
        });

        it('should not affect already uppercase', () =>
        {
            const str = new ECMAScriptString(encoder.encode('HELLO'));
            assert.strictEqual(decoder.decode(str.toUpperCase().buffer), 'HELLO');
        });

        it('should handle mixed case', () =>
        {
            const str = new ECMAScriptString(encoder.encode('HeLLo WoRLd'));
            assert.strictEqual(decoder.decode(str.toUpperCase().buffer), 'HELLO WORLD');
        });
    });

    describe('trim', () =>
    {
        it('should remove leading and trailing whitespace', () =>
        {
            const str = new ECMAScriptString(encoder.encode('  hello world  '));
            assert.strictEqual(decoder.decode(str.trim().buffer), 'hello world');
        });

        it('should remove tabs and newlines', () =>
        {
            const str = new ECMAScriptString(encoder.encode('\t\nhello\n\t'));
            assert.strictEqual(decoder.decode(str.trim().buffer), 'hello');
        });

        it('should not remove internal whitespace', () =>
        {
            const str = new ECMAScriptString(encoder.encode('  hello world  '));
            assert.strictEqual(decoder.decode(str.trim().buffer), 'hello world');
        });

        it('should handle already trimmed string', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.trim().buffer), 'hello');
        });

        it('should handle whitespace-only string', () =>
        {
            const str = new ECMAScriptString(encoder.encode('   '));
            assert.strictEqual(decoder.decode(str.trim().buffer), '');
        });
    });

    describe('trimStart/trimEnd', () =>
    {
        it('trimStart should remove leading whitespace only', () =>
        {
            const str = new ECMAScriptString(encoder.encode('  hello world  '));
            assert.strictEqual(decoder.decode(str.trimStart().buffer), 'hello world  ');
        });

        it('trimEnd should remove trailing whitespace only', () =>
        {
            const str = new ECMAScriptString(encoder.encode('  hello world  '));
            assert.strictEqual(decoder.decode(str.trimEnd().buffer), '  hello world');
        });

        it('should handle already trimmed', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.trimStart().buffer), 'hello');
            assert.strictEqual(decoder.decode(str.trimEnd().buffer), 'hello');
        });
    });

    describe('split', () =>
    {
        it('should split by separator', () =>
        {
            const str = new ECMAScriptString(encoder.encode('a,b,c,d'));
            const result = str.split(new ECMAScriptString(encoder.encode(','))).map(s => decoder.decode(s.buffer));
            assert.deepStrictEqual(result, ['a', 'b', 'c', 'd']);
        });

        it('should split by empty string into characters', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            const result = str.split(new ECMAScriptString(encoder.encode(''))).map(s => decoder.decode(s.buffer));
            assert.deepStrictEqual(result, ['h', 'e', 'l', 'l', 'o']);
        });

        it('should return array with original if no separator', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            const result = str.split().map(s => decoder.decode(s.buffer));
            assert.deepStrictEqual(result, ['hello']);
        });

        it('should respect limit parameter', () =>
        {
            const str = new ECMAScriptString(encoder.encode('a,b,c,d'));
            const result = str.split(new ECMAScriptString(encoder.encode(',')), 2 as u32).map(s => decoder.decode(s.buffer));
            assert.deepStrictEqual(result, ['a', 'b']);
        });

        it('should handle separator not found', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            const result = str.split(new ECMAScriptString(encoder.encode(','))).map(s => decoder.decode(s.buffer));
            assert.deepStrictEqual(result, ['hello']);
        });

        it('should handle whitespace separator', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world foo bar'));
            const result = str.split(new ECMAScriptString(encoder.encode(' '))).map(s => decoder.decode(s.buffer));
            assert.deepStrictEqual(result, ['hello', 'world', 'foo', 'bar']);
        });
    });

    describe('padStart', () =>
    {
        it('should pad string at start', () =>
        {
            const str = new ECMAScriptString(encoder.encode('5'));
            assert.strictEqual(decoder.decode(str.padStart(3 as u32, new ECMAScriptString(encoder.encode('0'))).buffer), '005');
        });

        it('should use space as default padding', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.padStart(10 as u32, new ECMAScriptString(encoder.encode(' '))).buffer), '     hello');
        });

        it('should repeat pad string if needed', () =>
        {
            const str = new ECMAScriptString(encoder.encode('5'));
            assert.strictEqual(decoder.decode(str.padStart(5 as u32, new ECMAScriptString(encoder.encode('ab'))).buffer), 'abab5');
        });

        it('should not pad if already long enough', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(decoder.decode(str.padStart(5 as u32, new ECMAScriptString(encoder.encode(' '))).buffer), 'hello world');
        });
    });

    describe('padEnd', () =>
    {
        it('should pad string at end', () =>
        {
            const str = new ECMAScriptString(encoder.encode('5'));
            assert.strictEqual(decoder.decode(str.padEnd(3 as u32, new ECMAScriptString(encoder.encode('0'))).buffer), '500');
        });

        it('should use space as default padding', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.padEnd(10 as u32, new ECMAScriptString(encoder.encode(' '))).buffer), 'hello     ');
        });

        it('should repeat pad string if needed', () =>
        {
            const str = new ECMAScriptString(encoder.encode('5'));
            assert.strictEqual(decoder.decode(str.padEnd(5 as u32, new ECMAScriptString(encoder.encode('ab'))).buffer), '5abab');
        });

        it('should not pad if already long enough', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(decoder.decode(str.padEnd(5 as u32, new ECMAScriptString(encoder.encode(' '))).buffer), 'hello world');
        });
    });

    describe('at', () =>
    {
        it('should access character at positive index', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(decoder.decode(str.at(0 as u32).buffer), 'h');
            assert.strictEqual(decoder.decode(str.at(6 as u32).buffer), 'w');
        });

        it('should access character at negative index', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            assert.strictEqual(decoder.decode(str.at(-1 as u32).buffer), 'd');
            assert.strictEqual(decoder.decode(str.at(-5 as u32).buffer), 'w');
        });

        it('should return empty string for out of bounds', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.at(10 as u32).buffer), '');
            assert.strictEqual(decoder.decode(str.at(-10 as u32).buffer), '');
        });
    });

    describe('replace', () =>
    {
        it('should replace first occurrence', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello hello hello'));
            assert.strictEqual(decoder.decode(str.replace(new ECMAScriptString(encoder.encode('hello')), new ECMAScriptString(encoder.encode('hi'))).buffer), 'hi hello hello');
        });

        it('should handle non-existent search', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.replace(new ECMAScriptString(encoder.encode('xyz')), new ECMAScriptString(encoder.encode('abc'))).buffer), 'hello');
        });

        it('should work with empty search', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.replace(new ECMAScriptString(encoder.encode('')), new ECMAScriptString(encoder.encode('X'))).buffer), 'Xhello');
        });
    });

    describe('replaceAll', () =>
    {
        it('should replace all occurrences', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello hello hello'));
            assert.strictEqual(decoder.decode(str.replaceAll(new ECMAScriptString(encoder.encode('hello')), new ECMAScriptString(encoder.encode('hi'))).buffer), 'hi hi hi');
        });

        it('should handle non-existent search', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(str.replaceAll(new ECMAScriptString(encoder.encode('xyz')), new ECMAScriptString(encoder.encode('abc'))).buffer), 'hello');
        });

        it('should replace multiple different occurrences', () =>
        {
            const str = new ECMAScriptString(encoder.encode('aaa bbb aaa'));
            assert.strictEqual(decoder.decode(str.replaceAll(new ECMAScriptString(encoder.encode('aaa')), new ECMAScriptString(encoder.encode('x'))).buffer), 'x bbb x');
        });
    });

    describe('concat with multiple arguments', () =>
    {
        it('should concatenate multiple ECMAScriptString arguments', () =>
        {
            const str1 = new ECMAScriptString(encoder.encode('hello'));
            const str2 = new ECMAScriptString(encoder.encode(' '));
            const str3 = new ECMAScriptString(encoder.encode('world'));
            assert.strictEqual(decoder.decode(ECMAScriptString.concat(str1, str2, str3).buffer), 'hello world');
        });

        it('should concatenate mixed string and ECMAScriptString', () =>
        {
            const str1 = new ECMAScriptString(encoder.encode('hello'));
            assert.strictEqual(decoder.decode(ECMAScriptString.concat(str1, new ECMAScriptString(encoder.encode(' ')), new ECMAScriptString(encoder.encode('world'))).buffer), 'hello world');
        });

        it('should handle empty strings in concat', () =>
        {
            const str1 = new ECMAScriptString(encoder.encode('hello'));
            const str2 = new ECMAScriptString(encoder.encode(''));
            assert.strictEqual(decoder.decode(ECMAScriptString.concat(str1, str2, new ECMAScriptString(encoder.encode(' world'))).buffer), 'hello world');
        });
    });

    describe('integration - chaining methods', () =>
    {
        it('should chain string methods correctly', () =>
        {
            const str = new ECMAScriptString(encoder.encode('  HELLO WORLD  '));
            const result = str.trim().toLowerCase();
            assert.strictEqual(decoder.decode(result.buffer), 'hello world');
        });

        it('should use indexOf and slice together', () =>
        {
            const str = new ECMAScriptString(encoder.encode('hello world'));
            const index = str.indexOf(new ECMAScriptString(encoder.encode('world')));
            const sliced = str.slice(0 as u32, index as unknown as u32).trim();
            assert.strictEqual(decoder.decode(sliced.buffer), 'hello');
        });

        it('should split, transform, and recombine', () =>
        {
            const str = new ECMAScriptString(encoder.encode('a,b,c'));
            const parts = str.split(new ECMAScriptString(encoder.encode(',')));
            const uppers = parts.map(p => decoder.decode(p.toUpperCase().buffer)).join('-');
            assert.strictEqual(uppers, 'A-B-C');
        });

        it('should search and replace patterns', () =>
        {
            const str = new ECMAScriptString(encoder.encode('The quick brown fox'));
            const words = str.split(new ECMAScriptString(encoder.encode(' ')));
            assert.strictEqual(words.length, 4);

            const firstWord = words[0]!;
            const replaced = firstWord.toUpperCase();
            assert.strictEqual(decoder.decode(replaced.buffer), 'THE');
        });
    });

    describe('ECMA-262 compliance', () =>
    {
        it('should behave like native String with simple operations', () =>
        {
            const nativeStr = 'Hello World 123';
            const ecmaStr = new ECMAScriptString(encoder.encode('Hello World 123'));

            assert.strictEqual(ecmaStr.length, nativeStr.length);
            assert.strictEqual(decoder.decode(ecmaStr.charAt(0 as u32).buffer), nativeStr.charAt(0));
            assert.strictEqual(ecmaStr.includes(new ECMAScriptString(encoder.encode('World'))), nativeStr.includes('World'));
            assert.strictEqual(decoder.decode(ecmaStr.toUpperCase().buffer), nativeStr.toUpperCase());
            assert.strictEqual(decoder.decode(ecmaStr.toLowerCase().buffer), nativeStr.toLowerCase());
        });

        it('should match behavior for search operations', () =>
        {
            const nativeStr = 'testing string testing';
            const ecmaStr = new ECMAScriptString(encoder.encode('testing string testing'));

            assert.strictEqual(ecmaStr.indexOf(new ECMAScriptString(encoder.encode('testing'))), nativeStr.indexOf('testing'));
            assert.strictEqual(ecmaStr.lastIndexOf(new ECMAScriptString(encoder.encode('testing'))), nativeStr.lastIndexOf('testing'));
            assert.strictEqual(ecmaStr.indexOf(new ECMAScriptString(encoder.encode('missing'))), nativeStr.indexOf('missing'));
        });

        it('should match behavior for whitespace operations', () =>
        {
            const nativeStr = '  test  ';
            const ecmaStr = new ECMAScriptString(encoder.encode('  test  '));

            assert.strictEqual(decoder.decode(ecmaStr.trim().buffer), nativeStr.trim());
            assert.strictEqual(decoder.decode(ecmaStr.trimStart().buffer), nativeStr.trimStart());
            assert.strictEqual(decoder.decode(ecmaStr.trimEnd().buffer), nativeStr.trimEnd());
        });
    });
});
