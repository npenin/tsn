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

export const lambdaToken = new Token('=>');

export class LambdaPlugin<TNative> extends CachedParserPlugin<Located & { isAsync: boolean, returnType: Type<TNative> | undefined, parameters: PipelineRunResult<ParameterDeclaration<TNative>[]> }, FunctionDeclaration<TNative>, TNative>
{

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'expressions')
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

        // Optional return type
        let returnType: Type<TNative> | undefined;
        if (view.read(':'))
        {
            view.skipWhitespaceAndComments();

            const returnTypeResult = parser.parseType(view, context.clone());
            if (!returnTypeResult.success || !returnTypeResult.output)
                return false;
            returnType = returnTypeResult.output;
            source.skipWhitespaceAndComments();
        }

        if (lambdaToken.can_parse(view))
        {
            this.addToCache(context.sourceFileName, source.offset, context.currentMode, { loc: { start: source.getPosition(), end: view.getPosition() }, parameters: params, isAsync, returnType });
            return true;
        }

        return false;
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>)
    {
        const start = source.getPosition();

        const match = this.getMatches(context.sourceFileName, start.offset, context.currentMode);
        let parametersResult: PipelineRunResult<ParameterDeclaration<TNative>[]>;
        let isAsync: boolean;
        let returnType: Type<TNative> | undefined;
        if (match)
        {
            parametersResult = match.parameters;
            isAsync = match.isAsync;
            returnType = match.returnType;
            source.offset = match.loc.end.offset;

        }
        else
        {
            console.warn('not using cached parsed parameters');
            debugger;
            isAsync = source.read('async');
            source.skipWhitespaceAndComments();
            parametersResult = FunctionDeclarationPlugin.parseParams(source, context, parser, true);

        }

        if (!parametersResult.success)
        {
            augmentResults(context, parametersResult);
            return asFailure(context);
        }
        const parameters: ParameterDeclaration<TNative>[] = parametersResult.output!;

        source.skipWhitespaceAndComments();
        let body: Located & BlockStatement | undefined;

        if (context.currentMode === 'expressions')
        {
            // // Optional return type
            // if (source.read(':'))
            // {
            //     source.skipWhitespaceAndComments();

            //     const returnTypeResult = parser.parseType(source, context);
            //     if (!returnTypeResult.success || !returnTypeResult.output)
            //         return asFailure<FunctionDeclaration<TNative>>(returnTypeResult);
            //     returnType = returnTypeResult.output;
            //     source.skipWhitespaceAndComments();
            // }

            if (!lambdaToken.parse(source))
                return context.reportUnrecoverableError(`${lambdaToken.value} was expected but found ${source.char}`);

            source.skipWhitespaceAndComments();

            // Body

            const bodyResult = asStatement(parser.parseStatement(source, context, 1), context);
            if (!bodyResult.success || !bodyResult.output)
                return asFailure<FunctionDeclaration<TNative>>(bodyResult);

            body = bodyResult.output as Located & BlockStatement;

            if (body.statementKind !== 'block')
                body = {
                    statementKind: 'block',
                    statements: [body],
                    loc: { start: body.loc.start, end: body.loc.end }
                } as Located & BlockStatement;

            const defaultParamInit = parameters.filter(p => p.initializer);
            for (const param of defaultParamInit)
            {
                body.statements.unshift({
                    statementKind: 'if',
                    condition: {
                        type: 'binary', operator: '===',
                        left: new ParameterExpression(param.name as string),
                        right: new ParameterExpression(BuiltInTypes.undefined.name),
                        loc: (param.initializer)!.loc,
                    } as Located & BinaryExpression<ExpressionLite>,
                    thenBranch: {
                        statementKind: 'expression', expression: {
                            type: ExpressionType.AssignmentExpression,
                            left: new ParameterExpression(param.name as string),
                            right: param.initializer,
                            loc: (param.initializer)!.loc
                        } as Located & AssignmentExpression,
                        loc: (param.initializer)!.loc
                    } as Located & ExpressionStatement,
                    loc: (param.initializer)!.loc
                } as Located & IfStatement)
            }
        }
        else
        {

            if (!lambdaToken.parse(source))
                return context.reportUnrecoverableError(`${lambdaToken.value} was expected but found ${source.char}`);

            source.skipWhitespaceAndComments();

            const returnTypeResult = parser.parseType(source, context);
            if (!returnTypeResult.success || !returnTypeResult.output)
                return asFailure<FunctionDeclaration<TNative>>(returnTypeResult);
            returnType = returnTypeResult.output;
            source.skipWhitespaceAndComments();

        }
        const statement: Located & (FunctionDeclaration<TNative> | FunctionSignature<TNative>) = {
            type: 'function-declaration',
            name: 'anonymous<' + crypto.randomUUID() + '>',
            parameters,
            isAsync,
            returnType: returnType,
            body: body as Located & BlockStatement,
            exported: false,
            generic: undefined,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
