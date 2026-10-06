/**
 * Class declaration plugin.
 * Parses class declarations and delegates member parsing to dedicated plugins via class-members mode.
 */

import type { Parser, StringCursor } from '../../../parser/parser.js';
import { formatAnalysisError, type NoPhaseSupport, type ParseContext, type PipelineContext, type PipelineRunResult } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import { initializeClassMemberTokens } from './class-member-utils.js';

import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { ClassDeclaration, Statement } from '../../../parser/statements/index.js';
import type { ClassProperty, ClassMethod, ClassAccessor } from '../../../parser/statements/class-member-types.js';
import type { Located, MaybeLocated } from '../../../shared/extensions.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';
import type { TypeExpression } from '../../../parser/types.js';
import { augmentResults } from '../../../pipeline/runner.js';
import { ParameterExpression } from '../../../parser/expressions/index.js';


const ClassToken = new Token('class');
const AbstractToken = new Token('abstract');
const implementsToken = new Token('implements');
const extendsToken = new Token('extends');

export interface GenericExpression<TNative> extends ExpressionLite
{
    type: 'generic',
    typeParams: Type<TNative>[];
    source: ExpressionLite;
}


export class ClassDeclarationPlugin<TNative> implements ParserWalkerPlugin<Located & ClassDeclaration<TNative>, TNative>
{
    can_walk(node: ExpressionLite | Statement): node is Located & ClassDeclaration<TNative>
    {
        return 'statementKind' in node && node.statementKind === 'class-declaration';
    }

    walk(statement: ClassDeclaration<TNative>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        for (const member of [statement.constructor, ...statement.properties, ...statement.methods, ...statement.accessors])
        {
            if (member)
                augmentResults(context, composer.walk(member, context, composer));
        }
        return context;
    }

    initializeParser(parser: Parser<TNative>): void
    {
        ClassToken.registerKeyword(parser);
        AbstractToken.registerKeyword(parser);
        // ExportToken.registerKeyword(parser);
        initializeClassMemberTokens(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements' && context.currentMode !== 'exports')
            return false;


        return AbstractToken.can_parse(source) || ClassToken.can_parse(source);

        // const exportView = ExportToken.peek(source, /\s/);
        // if (!exportView)
        //     return false;

        // return ClassToken.can_parse(exportView);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Statement)
    {
        if (!parser?.readIdentifier)
            debugger;
        source.skipWhitespaceAndComments();

        const start = source.getPosition();
        const exported = context.currentMode === 'exports';

        const abstract = !!AbstractToken.parse(source);
        source.skipWhitespaceAndComments();

        if (!ClassToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'class' keyword`, source.getPosition());
        }

        source.skipWhitespaceAndComments();

        // Parse class name
        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected class name`, source.getPosition());
        }
        source.skipWhitespaceAndComments();

        parser.enterMode('type-definition', context);
        const gen = parser.parsePostFix<MaybeLocated & Type<TNative>>(source, context, 1, { kind: 'typeRef', name: name });
        parser.exitMode('type-definition', context);

        const bases: ExpressionLite[] = [];
        if (extendsToken.parse(source))
        {
            source.skipWhitespaceAndComments();
            const extendOffset = source.offset;

            const clonedContext = context.clone();
            const base = parser.parseExpression(source, clonedContext, 51);
            // if (!base.success)

            //     return context.reportRecoverableError(`Expected type after 'extends'`, source.getPosition());
            source.skipWhitespaceAndComments();
            let typeName: string | undefined;
            if (!base.success)
            {
                source.offset = extendOffset;
                typeName = parser.readIdentifier(source);
            }
            if (!base.success && !typeName)
                return context.reportUnrecoverableError(`Expected type after 'extends'`, source.getPosition());
            if (source.read('<'))
            {
                base.output ??= Object.assign(new ParameterExpression(typeName!), { loc: { start: extendOffset, end: source.getPosition() } });
                const types = [];
                while (true)
                {
                    source.skipWhitespaceAndComments();
                    const type = parser.parseType(source, context, 0);
                    if (!type.success)
                        return type;
                    types.push(type.output);

                    source.skipWhitespaceAndComments();

                    if (source.read('>'))
                        break;

                    if (source.read(','))
                        continue;

                }
                bases.push({
                    type: 'generic',
                    source: base.output!,
                    typeParams: types,
                } as GenericExpression<TNative>)
            }
            else if (!base.success)
                return augmentResults(context, base);
            else
                bases.push(base.output!);
            source.skipWhitespaceAndComments();
        }

        const ifaces: Type<TNative>[] = [];
        if (implementsToken.parse(source))
        {
            source.skipWhitespaceAndComments();
            while (true)
            {
                const iface = parser.parseType(source, context, 1);
                if (!iface.success)
                    return context.reportRecoverableError(`Expected type after 'implements'`, source.getPosition());
                ifaces.push(iface.output!);
                source.skipWhitespaceAndComments();
                if (!source.read(','))
                    break;
                source.skipWhitespaceAndComments();
            }
        }

        if (!source.read('{'))
        {
            return context.reportRecoverableError(`Expected '{' after class name`, source.getPosition());
        }

        // Enter class-members mode to parse class members
        parser.enterMode('class-members', context);

        const properties: ClassProperty<Type<TNative>>[] = [];
        const methods: (Located & ClassMethod<TNative>)[] = [];
        const accessors: (Located & ClassAccessor<Type<TNative>>)[] = [];
        let constructor: (Located & ClassMethod<TNative>) | undefined;

        while (!source.eof && source.char !== '}')
        {
            source.skipWhitespaceAndComments();

            if (source.char === '}') break;

            // Parse a class member using the plugins
            const member = parser.parse(source, context, parser) as any;

            if (!member.success)
            {
                return context//.reportRecoverableError(`Failed to parse class member: ${member.diagnostics.map(formatAnalysisError).join(', ')}`, source.getPosition());
            }

            // Categorize the member based on its statementKind
            const kind = member.output.statementKind || member.output.type;

            switch (kind)
            {
                case 'class-property':
                    properties.push(member.output);
                    source.skipWhitespaceAndComments();
                    parser.tryReadEndOfStatement(source);
                    break;
                case 'function-declaration':
                    if (member.output.name === 'constructor' && member.output.visibility === 'public' && !member.output.static)
                        constructor = member.output;
                    else
                        methods.push(member.output);
                    break;

                case 'class-accessor':
                    accessors.push(member.output);
                    source.skipWhitespaceAndComments();
                    parser.tryReadEndOfStatement(source);
                    break;
            }

            source.skipWhitespaceAndComments();
        }

        if (!source.read('}'))
        {
            return context.reportRecoverableError(`Expected '}' to close class body`, source.getPosition());
        }

        // Exit class-members mode
        if (!parser.exitMode('class-members', context).success)
            return context;

        const statement: Located & ClassDeclaration<TNative> = {
            statementKind: 'class-declaration',
            abstract,
            name,
            properties,
            methods,
            accessors,
            constructor,
            exported,
            extends: bases[0],
            implements: ifaces.length > 0 ? ifaces : undefined,
            types: gen?.output?.kind === 'generic' ? gen?.output?.typeParams : undefined,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
