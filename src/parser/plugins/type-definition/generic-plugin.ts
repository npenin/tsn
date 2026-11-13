/**
 * Type parsing plugin for handling single type annotations.
 * Parses type syntax including:
 * - Built-in types (i32, i64, f32, f64, etc.)
 * - Pointer types (ptr, ptr<T>, T*)
 * - Struct/class types
 * 
 * Union types are handled separately by TypeUnionPlugin.
 */

import { VoidToken } from "../../../compiler/plugins/ecmascript/void-operator.js";
import { formatType } from "../../../compiler/semantic/plugins/type-inference/_type-match.js";
import type { Type, TypeParam } from "../../../compiler/semantic/plugins/type-inference/_types.js";
import { i32Type, i8Type, type LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import { augmentResults } from "../../../pipeline/index.js";
import type { Located, MaybeLocated } from "../../../shared/extensions.js";
import { type PostfixPlugin, type ParserPlugin } from "../../../shared/parser-plugin.js";
import type { ExpressionLite } from "../../expressions/expression.js";
import { Token } from "../../helpers/token.js";
import { asFailure, ParseContext, type Parser, type StringCursor } from "../../parser.js";
import { type TypeExpression } from "../../types.js";
import { InfixPlugin } from "../infix-plugin.js";
import { commaToken } from '../../helpers/punctuation.js';

const genericTypeStart = new Token('<');
const genericTypeEnd = new Token('>');

export class TypeDefinitionGenericPlugin<TNative> implements PostfixPlugin<MaybeLocated & Type<TNative>, TNative>
{
    readonly isPostfix = true;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Located & Type<TNative>)
    {
        return context.currentMode === 'type-definition' && !!previous && genericTypeStart.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Located & Type<TNative>)
    {
        const start = source.getPosition();
        genericTypeStart.parse(source);

        const typeDecl = previous as Type<TNative>;

        const types: TypeParam<TNative>[] = [];
        while (true)
        {
            source.skipWhitespaceAndComments(context.tokens);
            const c = source.read('const');
            source.skipWhitespaceAndComments(context.tokens);

            const type: TypeParam<TNative> = { name: parser.readIdentifier(source)!, kind: 'typeParam' }
            if (type.name)
                context.tokens.push({
                    start: source.offset - type.name.length,
                    end: source.offset,
                    type: 'typeParameter',
                    modifiers: ['definition']
                })
            source.skipWhitespaceAndComments(context.tokens);
            if (source.read('extends'))
            {
                context.tokens.push({ start: source.offset - 'extends'.length, end: source.offset, type: 'keyword' });
                source.skipWhitespaceAndComments(context.tokens);
                const constraint = parser.parseType(source, context);
                if (!constraint.success)
                    return asFailure(augmentResults(context, constraint));
                type.constraint = constraint.output!;
                source.skipWhitespaceAndComments(context.tokens);
            }
            if (source.read('='))
            {
                source.skipWhitespaceAndComments(context.tokens);
                const def = parser.parseType(source, context);
                if (!def.success)
                    return asFailure(augmentResults(context, def));
                type.default = def.output!;
                source.skipWhitespaceAndComments(context.tokens);
            }

            types.push(type);

            if (!source.read(','))
                break;
        }
        source.skipWhitespaceAndComments(context.tokens);

        if (!source.read('>'))
            return context.reportUnrecoverableError('expected , or > but got ' + source.char);

        // source.skipWhitespace();
        // }
        // while (true);

        // Handle user-defined struct types
        source.skipWhitespaceAndComments(context.tokens);

        // const typeExpression: Located & TypeExpression<Type<LLVMIRType>> = {
        //     type: 'type-expression',
        //     internalType: { kind: 'generic', base: typeDecl.internalType, typeParams: args } as Type<LLVMIRType>,
        //     name: typeName,
        //     loc: { start, end: source.getPosition() }
        // };
        return context.pass({
            loc: { start, end: source.getPosition() },
            kind: 'generic' as const,
            base: typeDecl,
            typeParams: types
        });
    }

    describeMatch(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Located & Type<TNative>): string
    {
        const base = previous ? ('name' in previous && typeof previous.name === 'string' ? `'${previous.name}'` : formatType(previous)) : '<no previous type>';
        return `matched '${genericTypeStart.value}' after type ${base}: parses generic type-parameter declarations (${genericTypeStart.value}...${genericTypeEnd.value}) in mode '${context.currentMode}'`;
    }
}
