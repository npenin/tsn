import { describe, it } from 'node:test';
import assert from 'node:assert';

import { Parser, StringCursor } from '../parser/parser.js';
import type { ParseContext, PipelineRunResult } from '../pipeline/types.js';
import { DefaultPipelineContext } from '../pipeline/context.js';
import type { ExpressionLite } from '../parser/expressions/expression.js';
import { ParameterExpression } from '../parser/expressions/parameter-expression.js';
import type { Located } from '../shared/extensions.js';
import type { PostfixPlugin } from '../shared/parser-plugin.js';

class ForcedParserPlugin implements PostfixPlugin<Located & ExpressionLite, string>
{
    readonly isPostfix = true;

    can_parse(): boolean
    {
        return false;
    }

    parse(_source: StringCursor, context: ParseContext): PipelineRunResult<Located & ExpressionLite>
    {
        return context.pass(Object.assign(new ParameterExpression('forced'), {
            loc: { start: _source.getPosition(), end: _source.getPosition() }
        }));
    }
}

function createContext(): ParseContext
{
    return Object.assign(new DefaultPipelineContext('parse'), { currentMode: 'expressions' });
}

describe('Forced parser dispatch', () =>
{
    it('parses with a registered plugin class even when it does not match normally', () =>
    {
        const parser = new Parser<string>();
        parser.registerPlugin(new ForcedParserPlugin() as any);

        const result = parser.parseWith(ForcedParserPlugin, new StringCursor('input'), createContext());

        assert.strictEqual(result.success, true);
        assert.strictEqual((result.output as unknown as ParameterExpression<unknown>).name, 'forced');
    });

    it('reports an error when the forced plugin is not registered', () =>
    {
        const parser = new Parser<string>();

        const result = parser.parseWith(ForcedParserPlugin, new StringCursor('input'), createContext());

        assert.strictEqual(result.success, false);
        assert.match(result.diagnostics[0]?.message ?? '', /not registered/);
    });
});