/**
 * Instantiate expression plugin.
 * Handles constructor instantiation: new ClassName(args)
 * 
 * This plugin leverages CallPlugin-like logic to parse the constructor call,
 * then wraps the result in an InstantiateExpression.
 */

import type { ParseContext, Parser, StringCursor } from '../parser.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { InstantiateExpression } from '../expressions/instantiate-expression.js';
import { CallExpression } from '../expressions/call-expression.js';
import { Token } from '../helpers/token.js';
import type { ParserPlugin } from '../../shared/parser-plugin.js';
import type { PipelineRunResult } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';
import type { Type } from '../../compiler/semantic/plugins/type-inference/_types.js';
import { augmentResults } from '../../pipeline/index.js';
import type { TypeExpression } from '../types.js';
import { FunctionDeclarationPlugin } from '../../compiler/plugins/statements/function-declaration.js';
import { DelimitedPlugin } from './delimited-plugin.js';

export const newToken = new Token('new');

/**
 * Plugin for parsing `new` expressions (constructor calls).
 * Syntax: new ClassName(arg1, arg2, ...)
 * 
 * Leverages CallPlugin-like logic to parse arguments.
 */
export class NewPlugin<TType = string> implements ParserPlugin<Located & InstantiateExpression, TType>
{

    initializeParser(parser: Parser<TType>): void
    {
        newToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        // Only match in expression mode when we see `new` keyword and no previous expression
        if (context.currentMode !== 'expressions') return false;
        if (previous) return false;
        return newToken.can_parse(source, /\s/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>): PipelineRunResult<Located & InstantiateExpression>
    {
        const start = source.getPosition();
        // Consume the `new` keyword
        if (!newToken.parse(source))
        {
            return context.reportUnrecoverableError(`Expected 'new' keyword`, source.getPosition());
        }
        context.tokens.push({ start: start.offset, end: source.offset, type: 'keyword' });


        source.skipWhitespaceAndComments(context.tokens);

        // const type = parser.parseType(source, context);
        // augmentResults(context, type);
        // if (!type.success)
        //     return context;



        const call = parser.parseWithPostfix(source, context, 1)
        // const call = FunctionDeclarationPlugin.parseFunctionSignature(source, context, parser )
        if (!call.success || !call.output)
        {
            return context.reportUnrecoverableError(`Expected call expression after 'new'`, source.getPosition());
        }
        const callExpr = call.output as Located & (CallExpression<any, any>);
        return context.pass(Object.assign(new InstantiateExpression(callExpr), { loc: { start, end: source.getPosition() } }));
    }
}

