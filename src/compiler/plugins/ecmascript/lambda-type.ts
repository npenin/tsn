/**
 * Function Declaration Plugin
 * Parses: fn name(params) -> Type { ... }
 */


import { asFailure, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { FunctionDeclaration, FunctionSignature, ParameterDeclaration } from '../../../parser/statements/index.js';
import type { Located } from '../../../shared/extensions.js';
import { FunctionDeclarationPlugin } from '../statements/function-declaration.js';
import { augmentResults } from '../../../pipeline/index.js';
import { CachedParserPlugin } from '../../../shared/parser-plugin.js';
import type { TokenType } from '../../../language-service.js';

const lambdaToken = new Token('=>');

export class LambdaTypePlugin<TNative> extends CachedParserPlugin<Located & { isAsync: boolean, parameters: PipelineRunResult<ParameterDeclaration<TNative>[]>, tokens: ParseContext['tokens'] }, FunctionDeclaration<TNative>, TNative>
{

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

        view.skipWhitespaceAndComments(context.tokens);

        const params = FunctionDeclarationPlugin.parseParams(view, clonedContext, parser, true);
        if (!params.success)
            return false;

        view.skipWhitespaceAndComments(context.tokens);

        if (lambdaToken.can_parse(view))
        {
            this.addToCache(context.sourceFileName, source.offset, context.currentMode, { loc: { start: source.getPosition(), end: view.getPosition() }, parameters: params, isAsync, tokens: clonedContext.tokens });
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
            context.tokens.push(...match.tokens);
        }
        else
        {
            console.warn('not using cached parsed parameters');
            debugger;
            isAsync = source.read('async');
            source.skipWhitespaceAndComments(context.tokens);
            parametersResult = FunctionDeclarationPlugin.parseParams(source, context, parser);

        }

        if (!parametersResult.success)
        {
            augmentResults(context, parametersResult);
            return asFailure(context);
        }
        const parameters: ParameterDeclaration<TNative>[] = parametersResult.output!;


        source.skipWhitespaceAndComments(context.tokens);

        if (!lambdaToken.parse(source))
            return context.reportUnrecoverableError(`${lambdaToken.value} was expected but found ${source.char}`);

        source.skipWhitespaceAndComments(context.tokens);

        const returnTypeResult = parser.parseType(source, context);
        if (!returnTypeResult.success || !returnTypeResult.output)
            return asFailure<FunctionDeclaration<TNative>>(returnTypeResult);
        const returnType = returnTypeResult.output;
        source.skipWhitespaceAndComments(context.tokens);

        // `(x: number) => number` in a type position is a function type
        const statement = {
            kind: 'function',
            parameters: parameters.map(parameter => ({ name: parameter.name, type: parameter.declaredType, optional: !!parameter.optional, rest: !!parameter.rest })),
            returnType,
            loc: { start, end: source.getPosition() }
        } as unknown as Located & FunctionSignature<TNative>;

        return context.pass(statement);
    }
}
