/**
 * Import statement plugin.
 */


import { parseLibrarySpecifier } from '../../../shared/library-specifier.js';
import type { ParseContext, Parser, StringCursor } from '../../../parser/parser.js';
import type { PipelineRunResult } from '../../../pipeline/types.js';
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
    /** `import x from '...'` (not `{ x }`) */
    readonly default?: boolean;
}

/** the `type` modifier of `import type { A }` / `{ type A }`: not the start of a name (`typesEqual`) and not a name by itself (`{ type, other }`) */
function readTypeModifier(source: StringCursor): boolean
{
    const start = source.offset;
    if (!typeToken.parse(source))
        return false;
    const next = source.char;
    if (next !== undefined && /[A-Za-z0-9_$,}]/.test(next))
    {
        source.offset = start;
        return false;
    }
    return true;
}

export class ImportDeclarationPlugin<TNative> implements StatementParserPlugin<Located & ImportDeclaration, TNative>
{

    initializeParser(parser: Parser<TNative>): void
    {
        importToken.registerKeyword(parser, true);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: ExpressionLite): boolean
    {
        return (context.currentMode === 'declaration')
            && importToken.can_parse(source, /\s/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>)
    {
        source.skipWhitespaceAndComments(context.tokens);

        const start = source.getPosition();
        if (!importToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'import' keyword`, source.getPosition());
        }
        context.tokens.push({ start: start.offset, end: source.offset, type: 'keyword' })


        source.skipWhitespaceAndComments(context.tokens);

        let typeOnly = false;

        if (readTypeModifier(source))
        {
            typeOnly = true;
            context.tokens.push({ start: source.offset - typeToken.value.length, end: source.offset, type: 'keyword' });
            source.skipWhitespaceAndComments(context.tokens);
        }

        const imports = ImportDeclarationPlugin.parseModuleSpecifier(source, context, parser, { typeOnly, fromRequired: true, starRequiresAlias: true });

        if (!imports.success)
            return asFailure(imports);

        // `from 'lib:curl' with { header: 'curl/curl.h' }`: carried by the module path, which names the module
        let from = imports.output!.from;
        const clause = source.freeze();
        clause.skipWhitespaceAndComments(context.tokens);
        if (parseLibrarySpecifier(from) && clause.read('with'))
        {
            source.skipWhitespaceAndComments(context.tokens);
            source.read('with');
            context.tokens.push({ start: source.offset - 'with'.length, end: source.offset, type: 'keyword' });
            let header: string | undefined;
            for (const expected of ['{', 'header', ':'])
            {
                source.skipWhitespaceAndComments(context.tokens);
                if (!source.read(expected))
                    return context.reportRecoverableError(`Expected '${expected}' in the import attributes`, source.getPosition());
            }
            source.skipWhitespaceAndComments(context.tokens);
            const quote = source.char;
            if (quote === "'" || quote === '"')
            {
                source.read(quote);
                header = '';
                while (!source.eof && source.char !== quote)
                {
                    const character: string = source.char!;
                    header += character;
                    source.read(character);
                }
                source.read(quote);
            }
            source.skipWhitespaceAndComments(context.tokens);
            if (!header || !source.read('}'))
                return context.reportRecoverableError(`Expected { header: '..' } after 'with'`, source.getPosition());
            from += `?header=${header}`;
            source.skipWhitespaceAndComments(context.tokens);
            source.read(';');
        }

        const statement: Located & ImportDeclaration = {
            statementKind: 'import-declaration',
            ...imports.output!,
            from,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }

    public static parseModuleSpecifier<TType>(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TType>,
        { typeOnly, fromRequired }: { typeOnly: boolean, fromRequired: true, starRequiresAlias: boolean }
    ): PipelineRunResult<{ imports: ImportSpecifier[], from: string }>
    public static parseModuleSpecifier<TType>(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TType>,
        { typeOnly, fromRequired }: { typeOnly: boolean, fromRequired: boolean, starRequiresAlias: boolean }
    ): PipelineRunResult<{ imports: ImportSpecifier[], from?: string }>
    public static parseModuleSpecifier<TType>(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TType>,
        { typeOnly, fromRequired, starRequiresAlias }: { typeOnly: boolean, fromRequired: boolean, starRequiresAlias: boolean }
    ): PipelineRunResult<{ imports: ImportSpecifier[], from?: string }>
    {
        const imports: ImportSpecifier[] = [];

        let hasNamed = false;
        let hasNamespace = false;
        let hasDefault = false;
        let specifierCount = 0;

        source.skipWhitespaceAndComments(context.tokens);

        while (true)
        {
            if (specifierCount > 0)
            {
                // Between specifiers we require a comma. If there isn't one,
                // we're done with the specifier list (whatever comes next is
                // either 'from' or an error handled below).
                const beforeComma = source.offset;
                source.skipWhitespaceAndComments(context.tokens);
                if (!source.read(','))
                {
                    source.offset = beforeComma;
                    break;
                }
                source.skipWhitespaceAndComments(context.tokens);
            }

            if (source.read('{'))
            {
                // Named imports: { foo, bar as baz }
                if (hasNamed)
                {
                    return context.reportRecoverableError(`Duplicate named import clause`, source.getPosition());
                }

                // source.offset++;
                source.skipWhitespaceAndComments(context.tokens);

                while (!source.eof && source.char !== '}')
                {
                    source.skipWhitespaceAndComments(context.tokens);

                    let specifierTypeOnly = typeOnly;
                    if (!specifierTypeOnly)
                    {
                        if (readTypeModifier(source))
                        {
                            context.tokens.push({ start: source.offset - typeToken.value.length, end: source.offset, type: 'keyword' });

                            specifierTypeOnly = true;
                            source.skipWhitespaceAndComments(context.tokens);
                        }
                    }

                    const name = parser.readIdentifier(source);
                    if (!name)
                    {
                        return context.reportRecoverableError(`Expected import name`, source.getPosition());
                    }
                    context.tokens.push({ start: source.offset - name.length, end: source.offset, type: 'variable', modifiers: ['readonly'] });

                    source.skipWhitespaceAndComments(context.tokens);

                    let alias: string | undefined;
                    if (source.read('as'))
                    {
                        context.tokens.push({ start: source.offset - 2, end: source.offset, type: 'keyword' });
                        source.skipWhitespaceAndComments(context.tokens);

                        alias = parser.readIdentifier(source);
                        if (!alias)
                        {
                            return context.reportRecoverableError(`Expected alias name`, source.getPosition());
                        }
                        source.skipWhitespaceAndComments(context.tokens);
                    }

                    imports.push({ name, alias, typeOnly: specifierTypeOnly });

                    if (source.char === ',')
                    {
                        source.offset++;
                        source.skipWhitespaceAndComments(context.tokens);
                        continue;
                    }
                    break;
                }

                if (!source.read('}'))
                {
                    return context.reportRecoverableError(`Expected '}' after imports`, source.getPosition());
                }

                source.skipWhitespaceAndComments(context.tokens);
                hasNamed = true;
            }
            else if (source.char === '*')
            {
                // Namespace import: * as ns
                if (hasNamespace)
                {
                    return context.reportRecoverableError(`Duplicate namespace import`, source.getPosition());
                }

                source.offset++;
                source.skipWhitespaceAndComments(context.tokens);

                const readAs = source.read('as');

                source.skipWhitespaceAndComments(context.tokens);

                if (!readAs && starRequiresAlias)
                {
                    return context.reportRecoverableError(`Expected 'as' after '*' in namespace import`, source.getPosition());
                }

                let alias: string | undefined;
                if (readAs)
                {
                    source.skipWhitespaceAndComments(context.tokens);

                    alias = parser.parseNonKeyword(source, context.tokens, { allowTrailingWhiteSpace: true, onlyReserved: true });
                    if (!alias)
                    {
                        return context.reportRecoverableError(`Expected alias name`, source.getPosition());
                    }
                }

                imports.push({ name: '*', alias, typeOnly });
                source.skipWhitespaceAndComments(context.tokens);
                hasNamespace = true;
            }
            else
            {
                // Default import: foo
                const beforeDefault = source.offset;
                const name = parser.readIdentifier(source);
                if (!name)
                {
                    source.offset = beforeDefault;

                    if (specifierCount === 0)
                    {
                        // No specifiers at all (e.g. a side-effect-only import);
                        // let the 'from' handling below decide what's valid.
                        break;
                    }

                    return context.reportRecoverableError(`Expected import specifier after ','`, source.getPosition());
                }

                if (hasDefault)
                {
                    return context.reportRecoverableError(`Duplicate default import`, source.getPosition());
                }

                imports.push({ name, alias: undefined, typeOnly, default: true });
                source.skipWhitespaceAndComments(context.tokens);
                hasDefault = true;
            }

            specifierCount++;
        }

        const fromStart = source.offset;
        const readFrom = !!source.read('from');

        // Parse 'from' clause
        if (!readFrom && fromRequired)
        {
            return context.reportRecoverableError(`Expected 'from' keyword`, source.getPosition());
        }
        if (readFrom)
        {
            context.tokens.push({ start: fromStart, end: source.offset, type: 'keyword' })
            source.skipWhitespaceAndComments(context.tokens);

            const fromExp = asExpression(parser.parseExpression(source, context), context);
            if (!fromExp.success || !fromExp.output)
                return asFailure(fromExp);

            if (fromExp.output.type != ExpressionType.ConstantExpression || typeof (fromExp.output as Located & ConstantExpression<any>)?.value !== 'string')
            {
                return context.reportRecoverableError(`Expected string literal for module path`, source.getPosition());
            }

            // Optional semicolon
            parser.tryReadEndOfStatement(source);

            return context.pass({
                imports,
                from: (fromExp.output as Located & ConstantExpression<string>).value,
            });
        }

        return context.pass({
            imports,
        });
    }
}
