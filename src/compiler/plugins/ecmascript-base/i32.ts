import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import { i32, type Operator } from "../../semantic/plugins/type-inference/_types.js";
import { i1 } from "./i1.js";

const params = [
    { name: 'left', rest: false, optional: false, type: i32 },
    { name: 'right', rest: false, optional: false, type: i32 },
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
    ...common, tokenType: 'operator', operator, precedence, commutative, associative: commutative, returnType: i32, assignable: true, ...(follow ? { follow } : {}),
} as unknown as Operator<any, ExpressionLite>);
const comparison = (operator: string, precedence: number, commutative: boolean): Operator<any, ExpressionLite> => ({
    ...common, tokenType: 'operator', operator, precedence, commutative, associative: false, returnType: i1,
} as unknown as Operator<any, ExpressionLite>);

/** Signed 32-bit integer operators (`i32` values, e.g. libc results and `as i32` casts). */
export const i32Operators: Operator<any, ExpressionLite>[] = [
    arithmetic('+', 60, true, /(?!\+)/),
    arithmetic('-', 60, false, /(?!-)/),
    arithmetic('*', 70, true),
    arithmetic('/', 70, false),
    arithmetic('%', 70, false),
    comparison('<', 50, false),
    comparison('<=', 50, false),
    comparison('>', 50, false),
    comparison('>=', 50, false),
    comparison('==', 45, true),
    comparison('===', 45, true),
    comparison('!=', 45, true),
    comparison('!==', 45, true),
] as unknown as Operator<LLVMIRType, ExpressionLite>[];
