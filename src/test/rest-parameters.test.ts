import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Parser, StringCursor } from '../parser/parser.js';
import { canParseDelimitedEnd, delimitedOperatorDelimiters, hasDelimitedEndAhead, parseDelimitedEnd } from '../parser/plugins/rest-parameters.js';

function parserWithDelimiters(endOfStatement: RegExp = /[;\n]/g): Parser
{
    const parser = new Parser({}, /[a-zA-Z_]\w*/g, endOfStatement);
    parser.registerDelimiterPair('(', ')');
    parser.registerDelimiterPair('[', ']');
    parser.registerDelimiterPair('{', '}');
    return parser;
}

function probe(source: string, operator: string, partCount: number, restParameters: boolean[] = [], endOfStatement?: RegExp): boolean
{
    return hasDelimitedEndAhead(new StringCursor(source), operator, partCount, restParameters, parserWithDelimiters(endOfStatement));
}

describe('Delimited operator lookahead', () =>
{
    it('recognizes ordinary and generic calls', () =>
    {
        assert.equal(probe('(value)', '(,)', 1), true);
        assert.equal(probe('<number>(value)', '<,> (,)', 2, [true, true]), true);
        assert.equal(probe('<number> (value)', '<,> (,)', 2, [true, true]), true);
        assert.equal(probe('<number> /* comment */ (value)', '<,> (,)', 2, [true, true]), true);
        assert.equal(probe('<number> (value)', '<,>(,)', 2, [true, true]), false);
    });

    it('allows whitespace only when included in the operator delimiter', () =>
    {
        const flexibleEnd = delimitedOperatorDelimiters('<,> (,)', 2)!.ends[0]!;
        const exactEnd = delimitedOperatorDelimiters('<,>(,)', 2)!.ends[0]!;

        for (const source of ['> (', '> /* comment */ ('])
        {
            const cursor = new StringCursor(source);
            assert.equal(canParseDelimitedEnd(cursor, flexibleEnd), true);
            assert.equal(parseDelimitedEnd(cursor, flexibleEnd), true);
            assert.equal(cursor.offset, source.length);
            assert.equal(canParseDelimitedEnd(new StringCursor(source), exactEnd), false);
        }

        assert.equal(canParseDelimitedEnd(new StringCursor('>('), flexibleEnd), true);
        assert.equal(canParseDelimitedEnd(new StringCursor('>('), exactEnd), true);
    });

    it('recognizes ternaries and conditional types', () =>
    {
        assert.equal(probe('? left : right', '?,:', 1), true);
        assert.equal(probe('extends U ? X : Y', 'extends,?,:', 2), true);
    });

    it('keeps nested objects and arrays out of the outer delimiter search', () =>
    {
        assert.equal(probe('({ value: 1 })', '(,)', 1), true);
        assert.equal(probe('([a, { b: 2 }])', '(,)', 1), true);
    });

    it('stops at a statement terminator only at the outermost level', () =>
    {
        assert.equal(probe('(value;)', '(,)', 1), false);
        assert.equal(probe('({ value: 1; })', '(,)', 1), true);
    });

    it('rejects malformed or unclosed nesting', () =>
    {
        assert.equal(probe('({ value: 1 )', '(,)', 1), false);
        assert.equal(probe('([a, { b: 2 }])', '(,)', 1, [], /[;}\n]/g), true);
        assert.equal(probe('({ value: 1 }', '(,)', 1), false);
    });

    it('does not treat keyword substrings inside identifiers as boundaries', () =>
    {
        assert.equal(probe('(this.xxx)', '(,)', 1), true);
    });

    it('does not find delimiters after unrelated statement syntax', () =>
    {
        assert.equal(probe('(left; unrelated)', '(,)', 1), false);
        assert.equal(probe('(left + right)', '(,)', 1), true);
    });
});