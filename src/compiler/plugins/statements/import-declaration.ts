/**
 * Import statement plugin.
 */


import type { Parser, StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';

import { asExpression, asFailure } from '../../../parser/parser.js';

import { ExpressionType } from '../../../parser/expressions/expression-type.js';
import type { ConstantExpression } from '../../../parser/expressions/constant-expression.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';

const importToken = new Token('import');
const typeToken = new Token('type');
export interface ImportDeclaration extends Statement
{
    readonly statementKind: 'import-declaration';
    readonly imports: ImportSpecifier[];
    readonly from: string;
}

export interface ImportSpecifier
{
    readonly name: string;
    readonly alias: string | undefined;
    readonly typeOnly: boolean;
}

export class ImportDeclarationPlugin<TType> implements StatementParserPlugin<Located & ImportDeclaration, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        importToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        return (context.currentMode === 'declaration' || context.currentMode === 'statements')
            && importToken.can_parse(source, /\s/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        source.skipWhitespace();

        const start = source.getPosition();
        if (!importToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'import' keyword`, source.getPosition());
        }

        source.skipWhitespace();

        const imports: ImportSpecifier[] = [];
        let typeOnly = false;

        if (typeToken.parse(source))
        {
            typeOnly = true;
            source.skipWhitespace();
        }

        // Parse import specifiers
        if (source.read('{'))
        {
            // Named imports: import { foo, bar as baz } from 'module'
            source.skipWhitespace();

            while (!source.eof && source.char !== '}')
            {
                source.skipWhitespace();

                if (!typeOnly)
                {
                    if (typeToken.parse(source))
                    {
                        typeOnly = true;
                        source.skipWhitespace();
                    }
                }
                const name = parser.readIdentifier(source);
                if (!name)
                {
                    return context.reportRecoverableError(`Expected import name`, source.getPosition());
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

                imports.push({ name, alias, typeOnly });

                if (source.char === ',')
                {
                    source.offset++;
                    source.skipWhitespace();
                }
            }

            if (!source.read('}'))
            {
                return context.reportRecoverableError(`Expected '}' after imports`, source.getPosition());
            }

            source.skipWhitespace();
        }
        else
        {
            // Default import: import foo from 'module'
            const name = parser.readIdentifier(source);
            if (!name)
            {
                return context.reportRecoverableError(`Expected import name`, source.getPosition());
            }

            imports.push({ name, alias: undefined, typeOnly });
            source.skipWhitespace();
        }

        // Parse 'from' clause
        if (!source.read('from '))
        {
            return context.reportRecoverableError(`Expected 'from' keyword`, source.getPosition());
        }

        source.skipWhitespace();

        const fromExp = asExpression(parser.parseExpression(source, context), context);
        if (!fromExp.success || !fromExp.output)
            return fromExp;

        if (fromExp.output.type != ExpressionType.ConstantExpression || typeof (fromExp.output as Located & ConstantExpression<any>)?.value !== 'string')
        {
            return context.reportRecoverableError(`Expected string literal for module path`, source.getPosition());
        }

        // Optional semicolon
        parser.tryReadEndOfStatement(source);

        const statement: Located & ImportDeclaration = {
            statementKind: 'import-declaration',
            imports,
            from: (fromExp.output as Located & ConstantExpression<string>).value,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
