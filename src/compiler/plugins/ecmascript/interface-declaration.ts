/**
 * Interface declaration plugin.
 */

import { asFailure, type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';
import type { ClassAccessor, FunctionDeclaration, FunctionSignature, InterfaceDeclaration, InterfacePropertyDeclaration, MethodSignature, Statement } from '../../../parser/statements/index.js';
import type { NoPhaseSupport, ParseContext, PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located, MaybeLocated } from '../../../shared/extensions.js';
import { augmentResults } from '../../../pipeline/runner.js';
import type { GenericDeclarationType, Type, TypeParam, TypeReference } from '../../semantic/plugins/type-inference/_types.js';
import { FunctionDeclarationPlugin } from '../statements/function-declaration.js';

const interfaceToken = new Token('interface');

export class InterfaceDeclarationPlugin<TNative> implements ParserWalkerPlugin<Located & InterfaceDeclaration<TNative>, TNative, (Located & InterfaceDeclaration<TNative>) | InterfacePropertyDeclaration<Type<TNative>>>
{
    can_walk(node: ExpressionLite | Statement): node is (Located & InterfaceDeclaration<TNative>) | InterfacePropertyDeclaration<Type<TNative>>
    {
        return 'statementKind' in node && (node.statementKind === 'interface-declaration' || node.statementKind === 'interface-property');
    }

    walk(statement: (Located & InterfaceDeclaration<TNative>) | InterfacePropertyDeclaration<Type<TNative>>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        if (statement.statementKind === 'interface-property')
            return context;
        for (const member of [...statement.properties, ...statement.methods])
            augmentResults(context, composer.walk(member, context, composer));
        return context;
    }

    initializeParser(parser: Parser<TNative>): void
    {
        interfaceToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return (context.currentMode === 'declaration' || context.currentMode === 'exports') && interfaceToken.can_parse(source);
    }

    private static readNamedType<TNative>(source: StringCursor, context: ParseContext, parser: Parser<TNative>): PipelineRunResult<GenericDeclarationType<TNative> | TypeReference<TNative>>
    {
        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected interface name`, source.getPosition());
        }
        source.skipWhitespaceAndComments();

        let types: TypeParam<TNative>[] | undefined;
        if (source.read('<'))
        {
            types = [];
            while (true)
            {
                source.skipWhitespaceAndComments();
                const type: TypeParam<TNative> = { name: parser.readIdentifier(source)!, kind: 'typeParam' }
                source.skipWhitespaceAndComments();
                if (source.read('extends'))
                {
                    source.skipWhitespaceAndComments();
                    const constraint = parser.parseType(source, context);
                    if (!constraint.success)
                        return asFailure(augmentResults(context, constraint));
                    type.constraint = constraint.output!;
                    source.skipWhitespaceAndComments();
                }
                if (source.read('='))
                {
                    source.skipWhitespaceAndComments();
                    const def = parser.parseType(source, context);
                    if (!def.success)
                        return asFailure(augmentResults(context, def));
                    type.default = def.output!;
                    source.skipWhitespaceAndComments();
                }

                types.push(type);

                if (!source.read(','))
                    break;
            }
            source.skipWhitespaceAndComments();

            if (!source.read('>'))
                return context.reportUnrecoverableError('expected , or > but got ' + source.char);

            source.skipWhitespaceAndComments();
        }
        if (types?.length)
            return context.pass({
                kind: 'generic',
                name,
                typeParams: types
            })

        return context.pass({
            kind: 'typeRef',
            name,
        })

    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>): PipelineRunResult<Located & InterfaceDeclaration<TNative>>
    {
        const start = source.getPosition();
        source.skipWhitespaceAndComments();
        if (!interfaceToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'interface' keyword`, source.getPosition());
        }

        source.skipWhitespaceAndComments();

        // Parse interface name

        const nameResult = InterfaceDeclarationPlugin.readNamedType(source, context, parser);
        augmentResults(context, nameResult);
        if (!nameResult.success)
            return context;

        source.skipWhitespaceAndComments();

        const extensions: Type<TNative>[] = [];
        if (source.read('extends'))
        {
            source.skipWhitespaceAndComments();

            while (true)
            {
                const extend = parser.parseType(source, context);
                augmentResults(context, extend);
                if (!extend.success)
                    return context;
                extensions.push(extend.output!);

                source.skipWhitespaceAndComments();

                if (!source.read(','))
                    break;
                source.skipWhitespaceAndComments();
            }
        }

        // Parse body
        if (!source.read('{'))
        {
            return context.reportRecoverableError(`Expected '{' after interface name`, source.getPosition());
        }

        const properties: InterfacePropertyDeclaration<Type<TNative>>[] = [];
        const methods: MethodSignature<TNative>[] = [];
        const accessors: ClassAccessor<Type<TNative>>[] = [];

        while (!source.eof && !source.read('}'))
        {
            source.skipWhitespaceAndComments();

            if (source.read('}')) break;

            const memberStart = source.getPosition();
            // Parse readonly modifier
            const readonly = source.read('readonly ');
            let accessor: 'get' | 'set' | undefined;
            if (readonly)
                source.skipWhitespaceAndComments();
            else
            {
                if (source.read('get '))
                    accessor = 'get';
                else if (source.read('set '))
                    accessor = 'set';
                source.skipWhitespaceAndComments();
            }

            // Parse member name
            let memberName = parser.readIdentifier(source);
            if (!memberName)
            {
                if (parser.parseComments(source, context))
                {
                    source.skipWhitespaceAndComments();
                    memberName = parser.readIdentifier(source);
                    if (!memberName)
                        return context.reportRecoverableError(`Expected member name`, source.getPosition());
                }
                else
                    return context.reportRecoverableError(`Expected member name`, source.getPosition());
            }
            source.skipWhitespaceAndComments();

            // Check for optional marker
            const optional = source.read('?');
            if (optional) source.skipWhitespaceAndComments();

            // Parse colon
            if (!source.read(':'))
            {
                let type: Type<TNative> & MaybeLocated = { kind: 'typeRef', name: memberName };
                if (!accessor)
                {
                    parser.enterMode('type-definition', context);
                    try
                    {
                        const typeResult = parser.parsePostFix<MaybeLocated & Type<TNative>>(source, context, 1, type)
                        if (typeResult.success)
                            type = typeResult.output!;
                    }
                    finally
                    {
                        parser.exitMode('type-definition', context);
                    }
                }
                const params = FunctionDeclarationPlugin.parseParams(source, context, parser);
                augmentResults(context, params);
                if (!params.success)
                    return context;

                source.skipWhitespaceAndComments();

                let returnType: Type<TNative> | undefined;
                if (source.read(':'))
                {
                    source.skipWhitespaceAndComments();
                    const returnTypeResult = parser.parseType(source, context);
                    augmentResults(context, returnTypeResult);
                    if (!returnTypeResult.success)
                        return context;
                    returnType = returnTypeResult.output;
                }


                source.skipWhitespaceAndComments();

                if (accessor)
                    accessors.push({
                        kind: accessor,
                        name: memberName,
                        statementKind: 'class-accessor',
                        static: false,
                        type: returnType!,
                        visibility: 'public',
                        loc: { start: memberStart, end: source.getPosition() }
                    })
                else
                    // Check for method signature (function type)
                    methods.push({
                        name: memberName,
                        parameters: params.output!,
                        type: 'function-declaration',
                        isAsync: false,
                        exported: true,
                        generic: type.kind === 'generic' ? type.typeParams : [],
                        returnType,
                        loc: { start: memberStart, end: source.getPosition() }
                    });

                // Expect semicolon or comma
                parser.tryReadEndOfStatement(source)
                continue;
            }

            source.skipWhitespaceAndComments();

            // Parse type
            parser.enterMode('type', context);
            const typeResult = parser.parseWithPostfix<Type<TNative>>(source, context, 1);
            parser.exitMode('type', context);
            augmentResults(context, typeResult);
            if (!typeResult.success || !typeResult.output)
                return context;

            source.skipWhitespaceAndComments();

            // Check for method signature (function type)
            properties.push({
                statementKind: 'interface-property',
                name: memberName,
                type: typeResult.output,
                optional,
                readonly,
                loc: { start: memberStart, end: source.getPosition() }
            });

            // Expect semicolon or comma
            if (source.read(','))
                continue;

            parser.tryReadEndOfStatement(source)
            // return context;
        }

        const statement: Located & InterfaceDeclaration<TNative> = {
            statementKind: 'interface-declaration',
            name: nameResult.output?.name!,
            properties,
            extends: extensions,
            methods,
            constructors: [],
            types: nameResult.output?.kind === 'generic' ? nameResult.output.typeParams : undefined,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
