/**
 * Type parsing plugin for handling single type annotations.
 * Parses type syntax including:
 * - Built-in types (i32, i64, f32, f64, etc.)
 * - Pointer types (ptr, ptr<T>, T*)
 * - Struct/class types
 * 
 * Union types are handled separately by TypeUnionPlugin.
 */

import { formatType } from "../../../compiler/semantic/plugins/type-inference/_type-match.js";
import type { Type, TypeReference } from "../../../compiler/semantic/plugins/type-inference/_types.js";
import { augmentResults } from "../../../pipeline/index.js";

import type { Located, MaybeLocated } from "../../../shared/extensions.js";
import { type PostfixPlugin } from "../../../shared/parser-plugin.js";
import { Token } from "../../helpers/token.js";
import { ParseContext, type Parser, type StringCursor } from "../../parser.js";

export const genericTypeStart = new Token('<');
export const genericTypeEnd = new Token('>');

export class TypeGenericPlugin<TNative> implements PostfixPlugin<MaybeLocated & Type<TNative>, TNative>
{
    readonly isPostfix = true;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Located & Type<TNative>)
    {
        return context.currentMode === 'type' && !!previous && genericTypeStart.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Located & Type<TNative>)
    {
        const start = source.getPosition();
        genericTypeStart.parse(source);

        const typeDecl = previous as Type<TNative>;

        const types: TypeReference<TNative>[] = [];
        while (true)
        {
            source.skipWhitespaceAndComments(context.tokens);
            const base = parser.parseType(source, context);
            augmentResults(context, base);
            if (!base.success)
                return context;
            const type: TypeReference<TNative> = { base: base.output, kind: 'typeRef' };
            source.skipWhitespaceAndComments(context.tokens);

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
            kind: 'typeRef' as const,
            base: typeDecl,
            typeParams: types,
            typeArgs: types.map(type => type.base!),
        });
    }

    describeMatch(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Located & Type<TNative>): string
    {
        const base = previous ? ('name' in previous && typeof previous.name === 'string' ? `'${previous.name}'` : formatType(previous)) : '<no previous type>';
        return `matched '${genericTypeStart.value}' after type ${base}: parses generic type arguments (${genericTypeStart.value}...${genericTypeEnd.value}) in mode '${context.currentMode}'`;
    }
}
