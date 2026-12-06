import '../../../test/support/native-uint8array.js';
import { ECMAScriptString } from './string.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe('ECMAScriptString', () =>
{
    it('constructs from string', () =>
    {
        const s = new ECMAScriptString(encoder.encode('hello'));
        assert.equal(s.length, 5);
        assert.equal(decoder.decode(s.buffer), 'hello');
    });

    it('charAt returns correct character', () =>
    {
        const s = new ECMAScriptString(encoder.encode('world'));
        assert.equal(decoder.decode(s.charAt(1 as u32).buffer), 'o');
        assert.equal(decoder.decode(s.charAt(4 as u32).buffer), 'd');
        assert.equal(decoder.decode(s.charAt(5 as u32).buffer), '');
    });

    it('slice returns substring', () =>
    {
        const s = new ECMAScriptString(encoder.encode('abcdef'));
        assert.equal(decoder.decode(s.slice(1 as u32, 4 as u32).buffer), 'bcd');
        assert.equal(decoder.decode(s.slice(2 as u32).buffer), 'cdef');
    });

    it('concat joins two strings', () =>
    {
        const a = new ECMAScriptString(encoder.encode('foo'));
        const b = new ECMAScriptString(encoder.encode('bar'));
        assert.equal(decoder.decode(ECMAScriptString.concat(a, b).buffer), 'foobar');
    });
});
