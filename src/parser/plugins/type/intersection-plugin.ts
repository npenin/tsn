/**
 * Union type plugin for handling union types in type mode.
 * Handles the `|` operator between types.
 * Only works when parser is in 'type' mode.
 * 
 * Example: Type1 | Type2 | Type3
 */

import { isType, type InfixOperator, type IntersectionType, type Type } from "../../../compiler/semantic/plugins/type-inference/_types.js";
import type { PipelineContext } from "../../../pipeline/index.js";
import type { ExpressionLite } from "../../expressions/index.js";

export const intersectionOperator: InfixOperator<any, ExpressionLite> = {
    kind: 'function',
    operator: '&',
    tokenType: 'operator',
    follow: /\s/,
    parsingModes: ['type'],
    associativity: 'left',
    associative: true,
    commutative: true,
    distributive: true,
    parameters: [{
        name: 'left',
        type: { kind: 'typeRef', name: 'T1' }
    }, {
        name: 'right',
        type: { kind: 'typeRef', name: 'T2' }
    }],
    returnType: {
        kind: 'intersection',
        members: [
            { kind: 'typeRef', name: 'T1' },
            { kind: 'typeRef', name: 'T2' }
        ],
    },
    parse<T>(_context: PipelineContext<'parse'>, left: T, right: T): T
    {
        if (!isType(left) || !isType(right))
            throw new Error('left or right are not types');
        if (left.kind === 'intersection')
            if (right.kind === 'intersection')
                return { kind: 'intersection', members: [...left.members, ...right.members] } as T
            else
                return { kind: 'intersection', members: [...left.members, right] } as T
        else if (right.kind === 'intersection')
            return { kind: 'intersection', members: [left, ...right.members] } as T
        else
            return { kind: 'intersection', members: [left, right] } as T
    },
    precedence: 30,
    type: 'infix',
    assignable: true,
    typeParams: [{ kind: 'typeParam', name: 'T1' }, { kind: 'typeParam', name: 'T2' }]
}

// export class TypeIntersectionPlugin<NativeKind> extends InfixPlugin<TypeExpression<Type<NativeKind>>, Type<NativeKind>>
// {
//     // constructor()
//     // {
//     //     super('&', 30, 'left', ['type'], asCompilerType<Type<NativeKind>, ExpressionLite, Statement>);
//     // }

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
//         let intersectionType: Located & (IntersectionType<NativeKind>);
//         if (bin.left.internalType?.kind === 'intersection')
//             intersectionType = { loc: bin.left.loc, kind: 'intersection', members: bin.left.internalType.members };
//         else if (bin.right.internalType?.kind === 'intersection')
//             intersectionType = { loc: bin.right.loc, kind: 'intersection', members: bin.right.internalType.members };
//         else
//             intersectionType = {
//                 loc: { start: bin.loc.start, end: bin.loc.end },
//                 kind: 'intersection',
//                 members: [bin.left.internalType!, bin.right.internalType!]
//             };

//         return context.pass({
//             type: 'type-expression',
//             name: intersectionType.members.join(' & '),
//             internalType: intersectionType,
//         } as TypeExpression<Type<NativeKind>>);
//     }
// }
