import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import { ptr, type FunctionType, type Operator } from "../../semantic/plugins/type-inference/_types.js";
import { discriminantNarrow } from "../../semantic/plugins/type-inference/_narrowing.js";
import { i1 } from "./i1.js";

const comparisonFunction = {
    kind: 'function',
    parameters: [
        { name: 'left', rest: false, optional: false, type: ptr },
        { name: 'right', rest: false, optional: false, type: ptr },
    ],
    returnType: i1
} satisfies FunctionType<LLVMIRType>;

/** Pointer identity comparison (`a === b`), used by the runtime (Map / Set keys). */
export const ptrOperators = ['===', '==', '!==', '!='].map((operator): Operator<LLVMIRType, ExpressionLite> => ({
    ...comparisonFunction,
    operator,
    tokenType: 'operator',
    type: 'infix',
    associative: false,
    commutative: operator === '===' || operator === '==',
    distributive: false,
    transitive: false,
    precedence: 45,
    associativity: 'left',
    parsingModes: ['expressions'],
} as unknown as Operator<LLVMIRType, ExpressionLite>));

/**
 * Object identity (`a === b` on two values of the same class type). Declared generic so that the exact
 * overloads (number, string, ...) keep winning over it.
 */
export const identityOperators = ['===', '==', '!==', '!='].map((operator): Operator<LLVMIRType, ExpressionLite> => ({
    kind: 'function',
    operator,
    parameters: [
        { name: 'left', rest: false, optional: false, type: { kind: 'typeRef', name: 'T' } },
        { name: 'right', rest: false, optional: false, type: { kind: 'typeRef', name: 'T' } },
    ],
    typeParams: [{ kind: 'typeParam', name: 'T' }],
    returnType: i1,
    // `x.kind === 'lit'` narrows a discriminated union `x`
    narrow: (l: any, r: any, lk: any, rk: any, lookup: any, resolve: any) => discriminantNarrow(operator.startsWith('!'), l, r, lk, rk, lookup, resolve),
    tokenType: 'operator',
    type: 'infix',
    associative: false,
    commutative: false, // already symmetric
    distributive: false,
    transitive: false,
    precedence: 45,
    associativity: 'left',
    parsingModes: ['expressions'],
} as unknown as Operator<LLVMIRType, ExpressionLite>));
