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
import { constToken } from "../../../compiler/plugins/statements/variable-declaration.js";
import { BuiltInTypes, TypedArrayClassType, type Type } from "../../../compiler/semantic/plugins/type-inference/_types.js";
import type { ParseContext } from "../../../pipeline/types.js";
import type { Located } from "../../../shared/extensions.js";
import type { ParserPlugin } from "../../../shared/parser-plugin.js";
import type { ExpressionLite } from "../../expressions/expression.js";
import type { Parser, StringCursor } from "../../parser.js";
import { type TypeExpression } from "../../types.js";

export class TypeNamePlugin<TNative extends string> implements ParserPlugin<Located & Type<TNative>, TNative>
{
    readonly pluginTypes = ['parser'] as const;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Type<TNative>): boolean
    {
        const view = source.freeze();
        return context.currentMode === 'type' && (parser.canParseNonKeyword(source, { allowTrailingWhiteSpace: true, onlyReserved: false }) || VoidToken.can_parse(source) || constToken.can_parse(source) || previous?.kind === 'function' && previous.parameters.some(p => view.read(p.name as string)));
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: ExpressionLite)
    {
        const typeId = parser.readIdentifier(source) || VoidToken.parse(source) || constToken.parse(source);
        if (!typeId)
            return context.reportUnrecoverableError(`Expected type identifier`, source.getPosition());

        if (typeId in BuiltInTypes)
        {
            return context.pass(BuiltInTypes[typeId as keyof typeof BuiltInTypes]);
        }

        // Handle user-defined struct types
        source.skipWhitespaceAndComments();

        return context.pass({ kind: 'typeRef', name: typeId, typeArgs: [] });
    }
}
