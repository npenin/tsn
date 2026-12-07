import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import { u64, type Operator } from "../../semantic/plugins/type-inference/_types.js";
import { i1 } from "./i1.js";

const params = [
    { name: 'left', rest: false, optional: false, type: u64 },
    { name: 'right', rest: false, optional: false, type: u64 },
];

const common = {
    kind: 'function',
    tokenType: 'operator',
    type: 'infix',
    distributive: false,
    associativity: 'left',
    parsingModes: ['expressions'],
    parameters: params,
} as const;

const arithmetic = (operator: string, precedence: number, commutative: boolean, follow?: RegExp): Operator<any, ExpressionLite> => ({
    ...common, operator, precedence, commutative, associative: commutative, returnType: u64, assignable: true, ...(follow ? { follow } : {}),
} as unknown as Operator<any, ExpressionLite>);
const comparison = (operator: string, precedence: number, commutative: boolean): Operator<any, ExpressionLite> => ({
    ...common, operator, precedence, commutative, associative: false, returnType: i1,
} as unknown as Operator<any, ExpressionLite>);

/**
 * Unsigned 64-bit integer operators (`u64` and `usize` on a 64 bit target): integer arithmetic, bit operations and shifts,
 * no conversion to `number`. (`u32` has `<>` to a number; a 64 bit value has none: a double cannot hold it.)
 */
export const u64Operators: Operator<any, ExpressionLite>[] = [
    arithmetic('+', 60, true, /(?!\+)/),
    arithmetic('-', 60, false, /(?!-)/),
    arithmetic('*', 70, true),
    arithmetic('/', 70, false),
    arithmetic('%', 70, false),
    arithmetic('&', 30, true, /(?!&)/),
    arithmetic('|', 20, true, /(?!\|)/),
    arithmetic('^', 25, true),
    arithmetic('<<', 55, false),
    arithmetic('>>', 55, false),
    comparison('<', 50, false),
    comparison('<=', 50, false),
    comparison('>', 50, false),
    comparison('>=', 50, false),
    comparison('==', 45, true),
    comparison('===', 45, true),
    comparison('!=', 45, true),
    comparison('!==', 45, true),
] as unknown as Operator<LLVMIRType, ExpressionLite>[];
