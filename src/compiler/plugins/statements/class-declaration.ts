/**
 * Class declaration plugin.
 * Parses class declarations and delegates member parsing to dedicated plugins via class-members mode.
 */

import type { Parser, StringCursor } from '../../../parser/parser.js';
import { formatAnalysisError, type ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import { initializeClassMemberTokens } from './class-member-utils.js';

import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { ClassProperty, ClassMethod, ClassAccessor } from '../../../parser/statements/class-member-types.js';
import type { Located } from '../../../shared/extensions.js';

export interface ClassDeclaration<TType> extends Statement
{
    readonly statementKind: 'class-declaration';
    readonly name: string;
    readonly properties: ClassProperty<TType>[];
    readonly methods: (Located & ClassMethod<TType>)[];
    readonly accessors: (Located & ClassAccessor<TType>)[];
    readonly constructor: (Located & ClassMethod<TType>) | undefined;
    readonly exported?: boolean;
}

const ClassToken = new Token('class');
const ExportToken = new Token('export');

export class ClassDeclarationPlugin<TType> implements StatementParserPlugin<Located & ClassDeclaration<TType>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        ClassToken.registerKeyword(parser);
        ExportToken.registerKeyword(parser);
        initializeClassMemberTokens(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements')
            return false;

        if (ClassToken.can_parse(source))
            return true;

        const exportView = ExportToken.peek(source, /\s/);
        if (!exportView)
            return false;

        return ClassToken.can_parse(exportView);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        if (!parser?.readIdentifier)
            debugger;
        source.skipWhitespace();

        const start = source.getPosition();
        let exported = false;
        if (ExportToken.parse(source, /\s/))
        {
            exported = true;
            source.skipWhitespace();
        }

        if (!ClassToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'class' keyword`, source.getPosition());
        }

        source.skipWhitespace();

        // Parse class name
        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected class name`, source.getPosition());
        }
        source.skipWhitespace();

        if (!source.read('{'))
        {
            return context.reportRecoverableError(`Expected '{' after class name`, source.getPosition());
        }

        // Enter class-members mode to parse class members
        parser.enterMode('class-members', context);

        const properties: ClassProperty<TType>[] = [];
        const methods: (Located & ClassMethod<TType>)[] = [];
        const accessors: (Located & ClassAccessor<TType>)[] = [];
        let constructor: (Located & ClassMethod<TType>) | undefined;

        while (!source.eof && source.char !== '}')
        {
            source.skipWhitespace();

            if (source.char === '}') break;

            // Parse a class member using the plugins
            const member = parser.parse(source, context, parser) as any;

            if (!member.success)
            {
                return context.reportRecoverableError(`Failed to parse class member: ${member.diagnostics.map(formatAnalysisError).join(', ')}`, source.getPosition());
            }

            // Categorize the member based on its statementKind
            const kind = member.output.statementKind;

            switch (kind)
            {
                case 'class-property':
                    properties.push(member.output);
                    break;
                case 'function-declaration':
                    if (member.output.name === 'constructor' && member.output.visibility === 'public' && !member.output.static)
                        constructor = member.output;
                    else
                        methods.push(member.output);
                    break;

                case 'class-accessor':
                    accessors.push(member.output);
                    break;
            }

            source.skipWhitespace();
        }

        if (!source.read('}'))
        {
            return context.reportRecoverableError(`Expected '}' to close class body`, source.getPosition());
        }

        // Exit class-members mode
        if (!parser.exitMode('class-members', context).success)
            return context;

        const statement: Located & ClassDeclaration<TType> = {
            statementKind: 'class-declaration',
            name,
            properties,
            methods,
            accessors,
            constructor,
            exported,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
