import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ParseContext, Parser, StringCursor } from '../parser/parser.js';
import { canParseDelimitedEnd, delimitedOperatorDelimiters, hasDelimitedEndAhead, parseDelimitedEnd } from '../parser/plugins/rest-parameters.js';
import { DoubleQuotedStringPlugin } from '../parser/plugins/string-plugin.js';
import { RegexPlugin } from '../parser/plugins/regex-plugin.js';
import { DefaultPipelineContext } from '../pipeline/context.js';
import type { ConstantExpression } from '../parser/expressions/index.js';


function parserWithDelimiters(endOfStatement: RegExp = /[;\n]/g): Parser
{
    const parser = new Parser({}, /[a-zA-Z_]\w*/g, endOfStatement);
    parser.registerDelimiterPair('(', ')', 'delimiter', false);
    parser.registerDelimiterPair('[', ']', 'delimiter', false);
    parser.registerDelimiterPair('{', '}', 'delimiter', false);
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
            assert.equal(parseDelimitedEnd(cursor, flexibleEnd, []), true);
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

    it('ignores quote delimiters inside regex literals', () =>
    {
        const parser = parserWithDelimiters();
        parser.registerPlugin(new DoubleQuotedStringPlugin());
        parser.registerPlugin(new RegexPlugin());

        assert.equal(hasDelimitedEndAhead(new StringCursor('(/"/g)'), '(,)', 1, [], parser), true);
        assert.equal(hasDelimitedEndAhead(new StringCursor('(/\\//g)'), '(,)', 1, [], parser), true);
        assert.equal(hasDelimitedEndAhead(new StringCursor('(/[)/g)'), '(,)', 1, [], parser), true);
        assert.equal(hasDelimitedEndAhead(new StringCursor('(/[/)]/g)'), '(,)', 1, [], parser), true);
        assert.equal(hasDelimitedEndAhead(new StringCursor('(/[)]/g'), '(,)', 1, [], parser), false);
    });

    it('parses regex literals with slash characters in a character class', () =>
    {
        const parser = parserWithDelimiters();
        const plugin = new RegexPlugin();
        parser.registerPlugin(plugin);
        const context = Object.assign(new DefaultPipelineContext('parse'), { currentMode: 'expressions' }) as ParseContext;

        for (const source of ['/[/]/g', '/[/)]/g', '/[\\/]/g'])
        {
            const result = parser.parseWith<{ regexLiteral: RegExp; loc?: undefined }>(plugin, new StringCursor(source), context);
            assert.equal(result.success, true);
            // a literal is now `new RegExp(pattern, flags)`; the parsed regex stays on `regexLiteral`
            assert.equal(result.output?.regexLiteral.source, source.slice(1, source.lastIndexOf('/')));
            assert.equal(result.output?.regexLiteral.flags, 'g');
        }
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