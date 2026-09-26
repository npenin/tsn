/**
 * Function Declaration Plugin
 * Parses: fn name(params) -> Type { ... }
 */


import { asExpression, asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { BlockStatement, ExpressionStatement, FunctionDeclaration, FunctionSignature, IfStatement, ParameterDeclaration } from '../../../parser/statements/index.js';
import type { SourcePosition, SourceSpan, TypeExpression } from '../../../parser/types.js';
import type { Located } from '../../../shared/extensions.js';
import type { BinaryExpression } from '../../../parser/expressions/binary-expression.js';
import { ExpressionType, ParameterExpression } from '../../../parser/expressions/index.js';
import { BuiltInTypes, type Type } from '../../semantic/plugins/type-inference/_types.js';
import type { AssignmentExpression } from '../../../parser/expressions/assignment-expression.js';
import { FunctionDeclarationPlugin } from '../statements/function-declaration.js';
import { augmentResults } from '../../../pipeline/index.js';
import { CachedParserPlugin, type ParserPlugin } from '../../../shared/parser-plugin.js';

const lambdaToken = new Token('=>');

export class LambdaTypePlugin<TNative> extends CachedParserPlugin<Located & { isAsync: boolean, parameters: PipelineRunResult<ParameterDeclaration<TNative>[]> }, FunctionDeclaration<TNative>, TNative>
{
    readonly pluginTypes = ['parser'] as const;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'type')
            return false;

        const cache = this.getMatches(source.source, source.offset, context.currentMode);

        if (cache)
            return true;

        const view = source.freeze();
        const clonedContext = context.clone();
        // const singleParam = parser.readIdentifier(view);
        // if (singleParam)
        // {
        //     this.cachedParams = { loc: { start: source.getPosition(), end: view.getPosition() }, result: context.pass([{ name: singleParam } as ParameterDeclaration<Type<TType>>]) };
        // }
        // else
        // {

        const isAsync = view.read('async');

        view.skipWhitespaceAndComments();

        const params = FunctionDeclarationPlugin.parseParams(view, clonedContext, parser, true);
        if (!params.success)
            return false;

        view.skipWhitespaceAndComments();

        if (lambdaToken.can_parse(view))
        {
            this.addToCache(context.sourceFileName, source.offset, context.currentMode, { loc: { start: source.getPosition(), end: view.getPosition() }, parameters: params, isAsync });
            return true;
        }

        return false;
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>)
    {
        const start = source.getPosition();


        const match = this.getMatches(start.source, start.offset, context.currentMode);
        let parametersResult: PipelineRunResult<ParameterDeclaration<TNative>[]>;
        let isAsync: boolean;
        if (match)
        {
            parametersResult = match.parameters;
            isAsync = match.isAsync;
            source.offset = match.loc.end.offset;
        }
        else
        {
            console.warn('not using cached parsed parameters');
            debugger;
            isAsync = source.read('async');
            source.skipWhitespaceAndComments();
            parametersResult = FunctionDeclarationPlugin.parseParams(source, context, parser);

        }

        if (!parametersResult.success)
        {
            augmentResults(context, parametersResult);
            return asFailure(context);
        }
        const parameters: ParameterDeclaration<TNative>[] = parametersResult.output!;


        source.skipWhitespaceAndComments();

        if (!lambdaToken.parse(source))
            return context.reportUnrecoverableError(`${lambdaToken.value} was expected but found ${source.char}`);

        source.skipWhitespaceAndComments();

        const returnTypeResult = parser.parseType(source, context);
        if (!returnTypeResult.success || !returnTypeResult.output)
            return asFailure<FunctionDeclaration<TNative>>(returnTypeResult);
        const returnType = returnTypeResult.output;
        source.skipWhitespaceAndComments();

        const statement: Located & FunctionSignature<TNative> = {
            type: 'function-declaration',
            name: 'anonymous<' + crypto.randomUUID() + '>',
            parameters,
            isAsync,
            returnType: returnType,
            exported: false,
            generic: undefined,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
