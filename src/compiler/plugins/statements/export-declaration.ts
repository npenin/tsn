/**
 * Export statement plugin.
 */


import { asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

export interface ExportDeclaration extends Statement
{
    readonly statementKind: 'export-declaration';
    readonly exports: ExportSpecifier[];
    readonly declaration: Statement | undefined;
}

export interface ExportSpecifier
{
    readonly name: string;
    readonly alias: string | undefined;
}
const exportToken = new Token('export');

export class ExportDeclarationPlugin<TType> implements StatementParserPlugin<ExportDeclaration, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        exportToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite): boolean
    {
        return context.currentMode === 'declaration' && exportToken.can_parse(source, /\s/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        source.skipWhitespace();

        const start = source.getPosition();
        if (!exportToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'export' keyword`, source.getPosition());
        }

        source.skipWhitespace();

        let exports: ExportSpecifier[] = [];
        let declaration: Statement | undefined;

        // Check for export { } syntax
        const firstChar = source.char;

        if (firstChar === '{')
        {
            source.offset++;
            source.skipWhitespace();

            while (!source.eof && source.char !== '}')
            {
                source.skipWhitespace();

                const name = parser.readIdentifier(source);
                if (!name)
                {
                    return context.reportRecoverableError(`Expected export name`, source.getPosition());
                }
                source.skipWhitespace();

                let alias: string | undefined;
                if (source.read(' as '))
                {
                    source.skipWhitespace();

                    const alias = parser.readIdentifier(source);
                    if (!alias)
                    {
                        return context.reportRecoverableError(`Expected alias name`, source.getPosition());
                    }
                    source.skipWhitespace();
                }

                exports.push({ name, alias });

                if (source.char === ',')
                {
                    source.offset++;
                    source.skipWhitespace();
                }
            }

            if (!source.read('}'))
            {
                return context.reportRecoverableError(`Expected '}' after exports`, source.getPosition());
            }

            source.skipWhitespace();

            if (!parser.tryReadEndOfStatement(source, context))
                return context;
        }
        else
        {
            // Export declaration: export function foo() { }
            const declarationResult = asStatement(parser.parseStatement(source, context), context);
            if (!declarationResult.success || !declarationResult.output)
                return asFailure<ExportDeclaration>(declarationResult);
            declaration = declarationResult.output;
        }

        const statement: Located & ExportDeclaration = {
            statementKind: 'export-declaration',
            exports,
            declaration,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
