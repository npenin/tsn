import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import { ptr, type FunctionType, type Operator } from "../../semantic/plugins/type-inference/_types.js";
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
export const operators = ['===', '==', '!==', '!='].map(operator => ({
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
})) as Operator<LLVMIRType, ExpressionLite>[];
