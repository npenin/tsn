/**
 * Function Declaration Plugin
 * Parses: fn name(params) -> Type { ... }
 */


import { asExpression, asFailure, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { NoPhaseSupport, ParseContext, PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { BlockStatement, ClassDeclaration, ExpressionStatement, FunctionDeclaration, IfStatement, ParameterDeclaration, Statement, VariableDeclarationTarget } from '../../../parser/statements/index.js';
import type { Located, MaybeLocated } from '../../../shared/extensions.js';
import type { BinaryExpression } from '../../../parser/expressions/binary-expression.js';
import { ExpressionType, ParameterExpression } from '../../../parser/expressions/index.js';
import { BuiltInTypes, unknownType, type Type, type TypeParam } from '../../semantic/plugins/type-inference/_types.js';
import type { AssignmentExpression } from '../../../parser/expressions/assignment-expression.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';
import { parseModifiers, type Modifiers } from './class-member-utils.js';
import { augmentResults } from '../../../pipeline/index.js';
import { BraceBlockStatementPlugin } from './block-statement.js';
import { TypeDefinitionGenericPlugin } from '../../../parser/plugins/type-definition/generic-plugin.js';
import { VariableDeclarationPlugin } from './variable-declaration.js';

const token = new Token('function');
const async = new Token('async');

export type FunctionSignatureParseResult<TNative> = PipelineRunResult<{ typeParams: TypeParam<TNative>[] | undefined, parameters: ParameterDeclaration<TNative>[]; returnType: Type<TNative> | undefined }>;

export class FunctionDeclarationPlugin<TNative> implements ParserWalkerPlugin<Located & FunctionDeclaration<TNative>, TNative>
{

    initializeParser(parser: Parser<TNative>): void
    {
        token.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'expressions' && context.currentMode !== 'exports')
            return false;

        const view = source.freeze();
        parseModifiers(view)

        view.skipWhitespaceAndComments();
        return !!token.parse(view, /\s/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>)
    {
        const start = source.getPosition();

        const modifiers = parseModifiers(source)
        source.skipWhitespaceAndComments();


        token.parse(source);
        source.skipWhitespaceAndComments();

        // Name
        const name = parser.readIdentifier(source) ?? `anonymous<${crypto.randomUUID()}>`;

        parser.enterMode('type-definition', context);
        const gen = parser.parsePostFix<MaybeLocated & Type<TNative>>(source, context, 1, { kind: 'typeRef', name: name });
        parser.exitMode('type-definition', context);


        source.skipWhitespaceAndComments();

        const parametersResult = FunctionDeclarationPlugin.parseParams(source, context, parser);
        if (!parametersResult.success)
            return asFailure(parametersResult);
        const parameters = parametersResult.output!;

        source.skipWhitespaceAndComments();

        // Optional return type
        let returnType: Type<TNative> | undefined;
        if (source.read(':'))
        {
            source.skipWhitespaceAndComments();

            const returnTypeResult = parser.parseType(source, context, 1, { kind: 'function', returnType: unknownType, parameters: parameters.map(p => ({ name: p.name, type: p.declaredType! })), loc: { start, end: source.getPosition() } });
            if (!returnTypeResult.success || !returnTypeResult.output)
                return asFailure<FunctionDeclaration<TNative>>(returnTypeResult);
            returnType = returnTypeResult.output;
            source.skipWhitespaceAndComments();
        }

        // Body
        parser.enterMode('statements', context);
        const bodyResult = parser.parseWith(BraceBlockStatementPlugin, source, context);
        parser.exitMode('statements', context);
        if (!bodyResult.success || !bodyResult.output)
            return asFailure<FunctionDeclaration<TNative>>(bodyResult);

        let body = bodyResult.output as Located & BlockStatement;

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
                    left: Object.assign(new ParameterExpression(param.name as string), { loc: param.loc }),
                    right: Object.assign(new ParameterExpression(BuiltInTypes.undefined.name), { loc: param.loc }),
                    loc: (param.initializer)?.loc,
                } as Located & BinaryExpression<ExpressionLite>,
                thenBranch: {
                    statementKind: 'expression', expression: {
                        type: ExpressionType.AssignmentExpression,
                        left: Object.assign(new ParameterExpression(param.name as string), { loc: param.loc }),
                        right: param.initializer,
                        loc: { start: (param.initializer)?.loc?.start ?? param.loc?.start ?? start, end: (param.initializer)?.loc?.end ?? param.loc?.end ?? source.getPosition() }
                    } as Located & AssignmentExpression<Located & ExpressionLite>,
                    loc: (param.initializer)?.loc
                } as Located & ExpressionStatement,
                loc: (param.initializer)?.loc
            } as Located & IfStatement)
        }

        const statement: Located & FunctionDeclaration<TNative> = {
            type: 'function-declaration',
            name: name,
            parameters,
            isAsync: modifiers.isAsync ?? false,
            returnType: returnType,
            body: body as Located & BlockStatement,
            exported: false,
            generic: gen?.output?.kind === 'generic' ? gen?.output?.typeParams : undefined,
            loc: { start, end: body.loc.end }
        };

        if (context.currentMode === 'statements')
            return context.pass({
                statementKind: 'expression',
                expression: statement,
                loc: statement.loc,
            } as ExpressionStatement);

        return context.pass(statement);
    }
    public static parseFunctionSignature<TNative>(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TNative>,
        options?: { name?: string | undefined, allowReadonly?: boolean; allowMemberVisibility?: boolean; parent?: ClassDeclaration<TNative>; parseReturnType?: boolean }
    ): PipelineRunResult<{ typeParams: TypeParam<TNative>[] | undefined, parameters: ParameterDeclaration<TNative>[]; returnType: Type<TNative> | undefined }>
    {
        let gen: PipelineRunResult<MaybeLocated & Type<TNative>> | undefined;
        if (options?.name)
        {
            parser.enterMode('type-definition', context);
            try
            {
                const hasGen = parser.canParseWith(TypeDefinitionGenericPlugin, source, context, 1, { kind: 'typeRef', name: options.name });

                augmentResults(context, hasGen);
                if (!hasGen.canContinue)
                    return context;
                if (hasGen.output)
                {
                    gen = parser.parseWith(hasGen.output!, source, context, 1, { kind: 'typeRef', name: options.name });
                    augmentResults(context, gen);
                    if (!gen.canContinue)
                        return context;
                }
            }
            finally
            {
                parser.exitMode('type-definition', context);
            }

        }

        if (!source.read('('))
        {
            return context.reportUnrecoverableError(`Expected '('`, source.getPosition());
        }

        const parameters: ParameterDeclaration<TNative>[] = [];
        source.skipWhitespaceAndComments();

        if (!source.read(')'))
        {
            parser.enterMode('parameter', context);
            try
            {
                while (true)
                {
                    const paramStart = source.getPosition();
                    // const mutable = source.read('mut ');
                    // if (mutable) source.skipWhitespaceAndComments();

                    let memberVisibility: Modifiers | undefined;
                    if (options?.allowMemberVisibility)
                    {
                        memberVisibility = parseModifiers(source, { visibility: true });
                        source.skipWhitespaceAndComments();
                    }

                    if (options?.allowReadonly && source.read('readonly'))
                    {
                        if (!memberVisibility)
                            memberVisibility = { visibility: 'private', isStatic: false, isReadonly: true, isAbstract: false, isAsync: false };
                        else
                            memberVisibility.isReadonly = true;
                        source.skipWhitespaceAndComments();
                    }

                    // Check for rest parameter marker (...)
                    let rest = source.read('...');
                    if (rest) source.skipWhitespaceAndComments();

                    let decl: PipelineRunResult<{ optional: boolean, name: VariableDeclarationTarget<TNative>, declaredType: Type<TNative> | undefined, initializer: ExpressionLite | undefined }>;

                    decl = VariableDeclarationPlugin.parse(source, context, parser);

                    if (!decl.success)
                        return asFailure(decl);

                    if (!decl.output)
                        return context.reportUnrecoverableError('No declaration could be parsed');
                    // const paramName = parser.readIdentifier(source);
                    // if (!paramName)
                    // {
                    //     return context.reportRecoverableError(`Expected parameter name`, source.getPosition());
                    // }

                    // source.skipWhitespaceAndComments();

                    // // Check for optional parameter marker (?)
                    // let optional = source.read('?');
                    // if (optional) source.skipWhitespaceAndComments();

                    // let paramType: PipelineRunResult<Type<TNative>> | undefined;
                    // if (source.read(':'))
                    // {
                    //     source.skipWhitespaceAndComments();

                    //     paramType = parser.parseType(source, context);
                    //     if (!paramType.success || !paramType.output)
                    //         return asFailure(paramType);
                    // }
                    // source.skipWhitespaceAndComments();

                    // // Check for default value
                    // let defaultValue: ExpressionLite | undefined;
                    // if (source.read('='))
                    // {
                    //     source.skipWhitespaceAndComments();
                    //     optional = true; // Parameters with default values are implicitly optional
                    //     const defaultValueResult = asExpression(parser.parseExpression(source, context), context);
                    //     if (!defaultValueResult.success || !defaultValueResult.output)
                    //         return asFailure(defaultValueResult);
                    //     defaultValue = defaultValueResult.output;
                    //     source.skipWhitespaceAndComments();
                    // }

                    if (memberVisibility)
                        if (typeof decl.output.name !== 'string')
                            return context.reportRecoverableError('A class property cannot be a destructured property');
                        else
                            options?.parent?.properties.push({
                                statementKind: 'class-property',
                                name: decl.output!.name,
                                type: decl.output.declaredType ?? unknownType,
                                visibility: memberVisibility.visibility ?? 'public',
                                static: memberVisibility.isStatic ?? false,
                                readonly: memberVisibility.isReadonly ?? false,
                                optional: decl.output.optional,
                                initializer: decl.output.initializer,
                                loc: { start: paramStart, end: source.getPosition() }
                            });

                    parameters.push({
                        name: decl.output.name,
                        type: 'parameter-declaration',
                        declaredType: decl?.output.declaredType,
                        mutable: !memberVisibility?.isReadonly,
                        optional: decl.output.optional,
                        exported: false,
                        rest,
                        initializer: decl.output.initializer,
                        loc: { start: paramStart, end: source.getPosition() }
                    });

                    source.skipWhitespaceAndComments();
                    if (source.read(','))
                    {
                        source.skipWhitespaceAndComments();
                        if (source.read(')'))
                            break;
                        continue;
                    }

                    if (source.read(')'))
                        break;

                    return context.reportRecoverableError(`Expected ')' or ',' after parameter`, source.getPosition());
                }
            }
            finally
            {
                parser.exitMode('parameter', context);
            }
        }

        source.skipWhitespaceAndComments();

        let returnType: Type<TNative> | undefined;
        if (options?.parseReturnType !== false && source.read(':'))
        {
            source.skipWhitespaceAndComments();
            const returnTypeResult = parser.parseType(source, context);
            if (!returnTypeResult.success || !returnTypeResult.output)
                return asFailure(returnTypeResult);
            returnType = returnTypeResult.output;
        }

        source.skipWhitespaceAndComments();
        return context.pass({ typeParams: gen?.output?.kind === 'generic' ? gen.output.typeParams : undefined, parameters, returnType });
    }

    public static parseParams<TNative>(source: StringCursor, context: ParseContext, parser: Parser<TNative>, parseGeneric?: boolean): PipelineRunResult<ParameterDeclaration<TNative>[]>
    {
        const signature = FunctionDeclarationPlugin.parseFunctionSignature(source, context, parser, { parseReturnType: false, name: parseGeneric ? 'anon' : undefined });
        if (!signature.success)
            return asFailure(signature);
        return context.pass(signature.output!.parameters);
    }

    public can_walk(node: ExpressionLite | Statement): node is Located & FunctionDeclaration<TNative>
    {
        return 'type' in node && node.type === 'function-declaration' && !('visibility' in node);
    }

    public walk(statement: FunctionDeclaration<TNative>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        if (statement.body)
            return composer.walk(statement.body, context, composer);
        return context;
    }
}
