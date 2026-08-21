/**
 * Variable Declaration Plugin
 * Parses: let name = value; or let mut name = value; or const name = value;
 */


import { asExpression, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext } from '../../../pipeline/types.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { VariableDeclaration } from '../../../parser/statements/index.js';
import type { TypeExpression } from '../../../parser/types.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';

const letToken = new Token('let');
const constToken = new Token('const');
const assignToken = new Token('=');
const exportToken = new Token('export');

export class VariableDeclarationPlugin<TType> implements StatementParserPlugin<VariableDeclaration<TType>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        exportToken.registerKeyword(parser);
        letToken.registerKeyword(parser);
        constToken.registerKeyword(parser);
        assignToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        // if (context.currentMode !== 'statements') return false;
        if (letToken.can_parse(source, /\s/) || constToken.can_parse(source, /\s/))
            return true;

        const frozen = source.freeze();
        if (!exportToken.parse(frozen))
            return false;

        frozen.skipWhitespace();

        return letToken.can_parse(frozen, /\s/) || constToken.can_parse(frozen, /\s/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        source.skipWhitespace();


        const start = source.getPosition();

        const isExported = exportToken.parse(source);

        const isConst = constToken.parse(source);
        if (!isConst && !letToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'let' or 'const'`, source.getPosition());
        }

        source.skipWhitespace();

        // Check for 'mut'
        const mutable = !isConst && source.read('mut ');
        if (mutable) source.skipWhitespace();

        // Parse name
        const name = parser.readIdentifier(source);
        if (!name)
        {
            return context.reportRecoverableError(`Expected variable name`, source.getPosition());
        }

        source.skipWhitespace();

        // Optional type annotation
        let declaredType: Type<TType> | undefined;
        if (source.read(':'))
        {
            source.skipWhitespace();
            const declaredTypeResult = parser.readType(source, context);
            if (!declaredTypeResult.success || !declaredTypeResult.output)
                return declaredTypeResult;
            declaredType = declaredTypeResult.output;
            source.skipWhitespace();
        }

        // Optional initializer
        let initializer;
        if (assignToken.parse(source))
        {
            source.skipWhitespace();
            const initializerResult = asExpression(parser.parseExpression(source, context), context);
            if (!initializerResult.success || !initializerResult.output)
                return initializerResult;
            initializer = initializerResult.output;
        }

        source.skipWhitespace();
        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        // // Register the variable in the current scope immediately during parsing
        // // This allows identifier expressions to look up the variable
        // const currentScope = (parser.compiler as any).scopeStack[(parser.compiler as any).scopeStack.length - 1];
        // if (currentScope)
        // {
        //     const varType = declaredType ?? (initializer?.llvmType ? { llvmType: initializer.llvmType, kind: 0, equals: () => false } as any : { llvmType: 'i32', kind: 0, equals: () => false } as any);
        //     const varInfo = {
        //         name,
        //         type: varType,
        //         mutable: mutable ?? false,
        //         lifetime: { name: 'anon', scope: currentScope },
        //         ownership: 'owned' as any,
        //         borrowCount: 0,
        //         mutableBorrowed: false
        //     };
        //     currentScope.variables.set(name, varInfo);
        // }

        const statement: Located & VariableDeclaration<Type<TType>> = {
            statementKind: 'variable-declaration',
            name,
            mutable,
            exported: !!isExported,
            declaredType,
            initializer,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
