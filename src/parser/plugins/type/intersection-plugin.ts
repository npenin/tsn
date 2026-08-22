/**
 * Intersection type plugin for handling intersection types in type mode.
 * Handles the `&` operator between types.
 * Only works when parser is in 'type' mode.
 * 
 * Example: Type1 & Type2 & Type3
 */

import { isType, type InfixOperator, type IntersectionType, type Type } from "../../../compiler/semantic/plugins/type-inference/_types.js";

export const operator: InfixOperator<any> = {
    kind: 'function',
    operator: '&',
    parsingModes: ['type'],
    associativity: 'left',
    associative: true,
    commutative: true,
    distributive: true,
    params: [{
        name: 'left',
        type: { kind: 'typeRef', name: 'T1' },
        parsingMode: 'type'
    }, {
        name: 'right',
        type: { kind: 'typeRef', name: 'T2' },
        parsingMode: 'type'
    }],
    combine<T>(left: T, right: T): T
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
    returnType: {
        kind: 'intersection',
        members: [
            { kind: 'typeRef', name: 'T1' },
            { kind: 'typeRef', name: 'T2' }
        ],
    },
    precedence: 30,
    type: 'infix',
    assignable: false,
    typeParams: [{ name: 'T1' }, { name: 'T2' }]
}
