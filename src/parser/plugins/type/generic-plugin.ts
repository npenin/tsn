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
import type { Type } from "../../../compiler/semantic/plugins/type-inference/_types.js";
import { i32Type, i8Type, type LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import type { ParseContext, PipelineRunResult } from "../../../pipeline/types.js";
import type { Located } from "../../../shared/extensions.js";
import { type PostfixPlugin, type ParserPlugin } from "../../../shared/parser-plugin.js";
import type { ExpressionLite } from "../../expressions/expression.js";
import { Token } from "../../helpers/token.js";
import type { Parser, StringCursor } from "../../parser.js";
import { type TypeExpression } from "../../types.js";
import { InfixPlugin } from "../infix-plugin.js";
import { commaToken } from "../json-plugin.js";

const genericTypeStart = new Token('<');
const genericTypeEnd = new Token('>');

export class TypeGenericPlugin implements PostfixPlugin<Located & TypeExpression<Type<LLVMIRType>>, Type<LLVMIRType>>
{
    readonly isPostfix = true;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<Type<LLVMIRType>>, previous?: Located & ExpressionLite)
    {
        return context.currentMode === 'type' && !!previous && genericTypeStart.can_parse(source);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<Type<LLVMIRType>>, previous?: Located & ExpressionLite)
    {
        const start = source.getPosition();
        genericTypeStart.parse(source);

        const args: Type<LLVMIRType>[] = [];
        const typeDecl = previous as Located & TypeExpression<Type<LLVMIRType>>;
        let typeName = typeDecl.name + '<';

        do
        {
            const arg = parser.parse(source, context, parser)

            if (!arg.success)
                return context;

            const argType = arg.output as Located & TypeExpression<Type<LLVMIRType>>;

            args.push(argType.internalType!);

            typeName += argType.name;

            source.skipWhitespace();

            if (!commaToken.parse(source))
            {
                if (!genericTypeEnd.parse(source))
                    context.reportRecoverableError('Missing comma in generic type');

                typeName += '>'
                break;
            }

            source.skipWhitespace();

            typeName += ', ';
        }
        while (true);

        // Handle user-defined struct types
        source.skipWhitespace();

        const typeExpression: Located & TypeExpression<Type<LLVMIRType>> = {
            type: 'type-expression',
            internalType: { kind: 'generic', base: typeDecl.internalType, args } as Type<LLVMIRType>,
            name: typeName,
            loc: { start, end: source.getPosition() }
        };
        return context.pass(typeExpression);
    }
}
