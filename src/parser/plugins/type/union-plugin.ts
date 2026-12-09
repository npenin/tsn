/**
 * Union type plugin for handling union types in type mode.
 * Handles the `|` operator between types.
 * Only works when parser is in 'type' mode.
 * 
 * Example: Type1 | Type2 | Type3
 */

import { isType, type InfixOperator, type PrefixOperator } from "../../../compiler/semantic/plugins/type-inference/_types.js";
import type { PipelineContext } from "../../../pipeline/index.js";
import type { ExpressionLite } from "../../expressions/index.js";

export const unionOperator: InfixOperator<any, ExpressionLite> = {
    kind: 'function',
    operator: '|',
    tokenType: 'operator',
    follow: /\s/,
    parsingModes: ['type', 'type-definition'],
    associativity: 'left',
    associative: true,
    commutative: true,
    distributive: true,
    parameters: [{
        name: 'left',
        type: { kind: 'typeRef', name: 'T1' },
        parsingMode: 'type'
    }, {
        name: 'right',
        type: { kind: 'typeRef', name: 'T2' },
        parsingMode: 'type'
    }],
    parse<T>(_context: PipelineContext<'parse'>, left: T, right: T): T
    {
        if (!isType(left) || !isType(right))
            throw new Error('left or right are not types');
        if (left.kind === 'union')
            if (right.kind === 'union')
                return { kind: 'union', members: [...left.members, ...right.members] } as T
            else
                return { kind: 'union', members: [...left.members, right] } as T
        else if (right.kind === 'union')
            return { kind: 'union', members: [left, ...right.members] } as T
        else
            return { kind: 'union', members: [left, right] } as T
    },
    returnType: {
        kind: 'union',
        members: [
            { kind: 'typeRef', name: 'T1' },
            { kind: 'typeRef', name: 'T2' }
        ],
    },
    precedence: 20,
    type: 'infix',
    assignable: true,
    typeParams: [{ kind: 'typeParam', name: 'T1' }, { kind: 'typeParam', name: 'T2' }]
}

export const prefix: PrefixOperator<any, ExpressionLite> = {
    kind: 'function',
    operator: '|',
    tokenType: 'operator',
    parsingModes: ['type', 'type-definition'],
    associativity: 'right',
    parameters: [{
        name: 'operand',
        type: { kind: 'typeRef', name: 'T1' },
        parsingMode: 'type'
    }],
    parse<T>(_context: PipelineContext<'parse'>, left: T): T
    {
        return { kind: 'union', members: [left] } as T
    },
    returnType: {
        kind: 'union',
        members: [
            { kind: 'typeRef', name: 'T1' }
        ],
    },
    precedence: 20,
    type: 'prefix',
    assignable: true,
    typeParams: [{ kind: 'typeParam', name: 'T1' }]
}

// export class TypeUnionPlugin<NativeKind> extends InfixPlugin<TypeExpression<Type<NativeKind>>, Type<NativeKind>>
// {
//     constructor()
//     {
//         super('|', 20, 'left', ['type'], asCompilerType<Type<NativeKind>, ExpressionLite, Statement>);
//     }

//     /**
//      * Parse union of types: Type1 | Type2 | Type3 | ...
//      * Expects the first type to already be parsed and passed in.
//      */
//     public parse(
//         source: StringCursor,
//         context: ParseContext,
//         parser: Parser<Type<NativeKind>>,
//         previous?: Located & (ExpressionLite))
//     {
//         const parsed = super.parse(source, context, parser, previous);
//         if (!parsed.success)
//             return parsed;
//         if (!parsed.output)
//             context.reportUnrecoverableError(`Expected union expression`, source.getPosition());

//         const bin = parsed.output as unknown as Located & (BinaryExpression<Located & TypeExpression<Type<NativeKind>>>); // Consume the '|' operator

//         if (bin.left.type !== 'type-expression' || bin.right.type !== 'type-expression')
//             throw new Error(`Union types can only be formed from type expressions`);
//         let unionType: UnionType<NativeKind>;
//         if (bin.left.internalType.kind === 'union')
//         {
//             unionType = bin.left.internalType;
//             unionType.members.push(bin.right.internalType);
//         }
//         else if (bin.right.internalType.kind === 'union')
//         {
//             unionType = bin.right.internalType;
//             unionType.members.push(bin.left.internalType);
//         }
//         else
//             unionType = {
//                 kind: 'union',
//                 members: [bin.left.internalType, bin.right.internalType]
//             };

//         return context.pass({
//             type: 'type-expression',
//             name: unionType.members.join(' | '),
//             internalType: unionType,
//             // loc: { start: bin.left.loc.start, end: bin.right.loc.end, source: bin.left.loc.source ?? bin.right.loc.source }
//         } as Located & TypeExpression<Type<NativeKind>>);
//     }
// }
