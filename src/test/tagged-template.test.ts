import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ConstantExpression, TaggedTemplateExpression } from '../parser/expressions/index.js';
import { IdentifierPlugin } from '../parser/plugins/identifier-plugin.js';
import { MemberPlugin } from '../parser/plugins/member-plugin.js';
import { BacktickStringPlugin } from '../parser/plugins/string-plugin.js';
import { ParseContext, Parser, StringCursor } from '../parser/parser.js';
import { DefaultPipelineContext } from '../pipeline/context.js';


function createParser(): Parser
{
    const parser = new Parser({}, /[a-zA-Z_$][\w$]*/g);
    parser.registerPlugin(new IdentifierPlugin());
    parser.registerPlugin(new MemberPlugin());
    parser.registerPlugin(new BacktickStringPlugin());
    return parser;
}

// parser caches matches per (file, offset): every parse needs its own name
let parseCounter = 0;

function createExpressionContext(): ParseContext
{
    return new ParseContext(`memory:${++parseCounter}`);
}

describe('Tagged template parsing', () =>
{
    it('parses a member expression followed by a backtick template', () =>
    {
        const result = createParser().parseExpression(new StringCursor('String.raw`\\s`'), createExpressionContext());

        assert.equal(result.success, true);
        assert(result.output instanceof TaggedTemplateExpression);
        assert.equal(result.output.tag.type, 'member');
        assert(result.output.template instanceof ConstantExpression);
        // the constant holds the cooked text; the tag also gets the raw text (what String.raw returns)
        assert.equal(result.output.raw, '\\s');
    });

    it('continues to parse an untagged backtick string as a constant', () =>
    {
        const result = createParser().parseExpression(new StringCursor('`text`'), createExpressionContext());

        assert.equal(result.success, true);
        assert(result.output instanceof ConstantExpression);
        assert.equal(result.output.value, 'text');
    });
});