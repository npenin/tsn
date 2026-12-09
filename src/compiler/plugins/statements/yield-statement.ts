/**
 * `yield value;` in a `function*`. Only the statement form: the value `next()` was given is not read.
 * The backend rewrites generators into state machines (llvm/generator-lowering.ts), so no emitter sees it.
 */
import type { ParseContext, Parser, StringCursor } from '../../../parser/parser.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';
import type { PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { Located } from '../../../shared/extensions.js';
import type { Statement } from '../../../parser/statements/index.js';
import { ParameterExpression } from '../../../parser/expressions/parameter-expression.js';
import { asExpression, asFailure } from '../../../parser/parser.js';

export interface YieldStatement extends Statement
{
    readonly statementKind: 'yield';
    value: ExpressionLite;
}

// (not a reserved word elsewhere: `yield = 1`, `o.yield`, `{ yield: 1 }` stay expressions)
const keyword = /yield(?![\w$])(?!\s*[=.:,;)\]}])\s*/;

export class YieldStatementPlugin implements ParserWalkerPlugin<Located & YieldStatement>
{
    /** beats the expression statement */
    precedence = 1;

    can_walk(node: ExpressionLite | Statement): node is Located & YieldStatement
    {
        return 'statementKind' in node && node.statementKind === 'yield';
    }

    walk(statement: YieldStatement, context: PipelineContext<any>, composer: any): PipelineRunResult<any>
    {
        return composer.walk(statement.value, context, composer);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return context.currentMode === 'statements' && !!source.freeze().exec(keyword);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser)
    {
        const start = source.getPosition();
        source.exec(keyword);
        context.tokens.push({ start: start.offset, end: start.offset + 5, type: 'keyword' });
        const delegates = source.read('*');
        source.skipWhitespaceAndComments(context.tokens);
        const value = asExpression(parser.parseExpression(source, context), context);
        if (!value.success || !value.output)
            return asFailure(value);
        parser.tryReadEndOfStatement(source);
        const loc = { start, end: source.getPosition() };
        if (!delegates)
            return context.pass({ statementKind: 'yield', value: value.output, loc } as Located & YieldStatement);
        // `yield* xs` is `for (const x of xs) yield x;`
        const variable = `__delegated${start.offset}`;
        return context.pass({
            statementKind: 'for', loopType: 'for-of', variable, iterable: value.output, loc,
            body: { statementKind: 'yield', value: Object.assign(new ParameterExpression(variable), { loc }), loc },
        } as unknown as Located & YieldStatement);
    }
}
