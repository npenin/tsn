/**
 * Function Declaration Plugin
 * Parses: fn name(params) -> Type { ... }
 */


import { asExpression, asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { BlockStatement, ConstructorSignature, ExpressionStatement, FunctionDeclaration, FunctionSignature, IfStatement, InterfaceDeclaration, ParameterDeclaration } from '../../../parser/statements/index.js';
import type { SourcePosition, SourceSpan, TypeExpression } from '../../../parser/types.js';
import type { Located } from '../../../shared/extensions.js';
import type { BinaryExpression } from '../../../parser/expressions/binary-expression.js';
import { ExpressionType, ParameterExpression } from '../../../parser/expressions/index.js';
import { BuiltInTypes, type Type } from '../../semantic/plugins/type-inference/_types.js';
import type { AssignmentExpression } from '../../../parser/expressions/assignment-expression.js';
import { FunctionDeclarationPlugin } from '../statements/function-declaration.js';
import { augmentResults } from '../../../pipeline/index.js';
import { newToken } from '../../../parser/plugins/new-plugin.js';

const lambdaToken = new Token('=>');

export class AnonymousConstructorTypePlugin<TNative> implements StatementParserPlugin<InterfaceDeclaration<TNative>, TNative>
{
    readonly pluginTypes = ['parser'] as const;

    private cachedParams?: { loc: SourceSpan, result: PipelineRunResult<ParameterDeclaration<TNative>[]> } | undefined;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'type')
            return false;

        const view = source.freeze();
        const clonedContext = context.clone();

        if (!newToken.parse(view))
            return false;

        view.skipWhitespaceAndComments();
        // const singleParam = parser.readIdentifier(view);
        // if (singleParam)
        // {
        //     this.cachedParams = { loc: { start: source.getPosition(), end: view.getPosition() }, result: context.pass([{ name: singleParam } as ParameterDeclaration<Type<TType>>]) };
        // }
        // else
        // {
        const params = FunctionDeclarationPlugin.parseParams(view, clonedContext, parser);
        if (!params.success)
            return false;

        this.cachedParams = { loc: { start: source.getPosition(), end: view.getPosition() }, result: params };

        view.skipWhitespaceAndComments();
        // }

        return lambdaToken.can_parse(view);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>): PipelineRunResult<Located & InterfaceDeclaration<TNative>>
    {
        const start = source.getPosition();

        if (!newToken.parse(source))
            return context.reportUnrecoverableError(`Expected 'new' keyword`, source.getPosition());

        source.skipWhitespaceAndComments();

        let parametersResult: PipelineRunResult<ParameterDeclaration<TNative>[]>;
        if (start.source === this.cachedParams?.loc.start.source && start.offset === this.cachedParams?.loc.start.offset)
        {
            parametersResult = this.cachedParams.result;
            source.offset = this.cachedParams.loc.end.offset;
        }
        else
        {
            console.warn('not using cached parsed parameters');
            debugger;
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
            return asFailure<Located & InterfaceDeclaration<TNative>>(returnTypeResult);
        const returnType = returnTypeResult.output;
        source.skipWhitespaceAndComments();

        const statement: Located & ConstructorSignature<TNative> = {
            statementKind: 'constructor-declaration',
            parameters,
            returnType: returnType,
            exported: false,
            generic: undefined,
            loc: { start, end: source.getPosition() }
        };

        return context.pass({
            statementKind: 'interface-declaration',
            name: 'anon<' + crypto.randomUUID() + '>',
            constructors: [statement],
            properties: [],
            methods: [],
            exported: false,
            extends: [],
            types: [],
            loc: { start, end: source.getPosition() },
        });
    }
}
