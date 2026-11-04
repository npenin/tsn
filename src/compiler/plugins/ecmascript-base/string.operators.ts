import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import { CallExpression, ExpressionType } from "../../../parser/expressions/index.js";
import type { FunctionType, Operator } from "../../semantic/plugins/type-inference/_types.js";
import { ECMAScriptString } from "./string.js";

const binaryStringFunction = {
    kind: 'function',
    parameters: [
        { name: 'left', rest: false, optional: false, type: { kind: 'primitive', name: 'string' } },
        { name: 'right', rest: false, optional: false, type: { kind: 'primitive', name: 'any' } },
    ],
    returnType: { kind: 'primitive', name: 'string' }
} satisfies FunctionType<LLVMIRType>;

export const operators: Operator<any, ExpressionLite>[] = [
    {
        ...binaryStringFunction,
        tokenType: 'operator',
        operator: '+',
        follow: /(?!\+)/,
        type: 'infix',
        associative: true,
        commutative: false,
        distributive: false,
        precedence: 60,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
        replace(_context, left: ExpressionLite, right: ExpressionLite)
        {
            return {
                type: ExpressionType.CallExpression,
                arguments: [left, right],
                optional: false,
                source: { type: ExpressionType.ConstantExpression, value: ECMAScriptString },
                method: {
                    type: ExpressionType.ConstantExpression,
                    value: 'concat'
                }
            } as CallExpression<any, any>;
        }
    },
    {
        kind: 'function',
        type: 'implicit',
        parameters: [
            { name: 'this', rest: false, optional: false, type: { kind: 'primitive', name: 'string' } },
        ],
        returnType: { kind: 'native', native: 'cstring' },
        operator: '<>',
        tokenType: 'operator',
        precedence: 0,
        parsingModes: ['expressions']
    },
    {
        kind: 'function',
        type: 'implicit',
        parameters: [
            { name: 'this', rest: false, optional: false, type: { kind: 'native', native: 'cstring' } },
        ],
        returnType: { kind: 'primitive', name: 'string' },
        operator: '<>',
        tokenType: 'operator',
        precedence: 0,
        parsingModes: ['expressions']
    },
];