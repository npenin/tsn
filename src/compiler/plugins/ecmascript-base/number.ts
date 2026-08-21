import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import { AssignmentExpression } from "../../../parser/expressions/assignment-expression.js";
import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import { ConstantExpression, ExpressionType, ParameterExpression, UnaryExpression, type BinaryExpression } from "../../../parser/expressions/index.js";
import type { Located } from "../../../shared/extensions.js";
import { booleanType, numberType, u32, type FunctionType, type NativeType, type Operator } from "../../semantic/plugins/type-inference/_types.js";

const binaryFunction = {
    kind: 'function',
    params: [
        { name: 'left', rest: false, optional: false, type: numberType },
        { name: 'right', rest: false, optional: false, type: numberType },
    ],
    returnType: numberType
} satisfies FunctionType<LLVMIRType>;

const unaryFunction = {
    kind: 'function',
    params: [
        { name: 'operand', rest: false, optional: false, type: numberType },
    ],
    returnType: numberType
} satisfies FunctionType<LLVMIRType>;

const comparisonFunction = {
    kind: 'function',
    params: [
        { name: 'left', rest: false, optional: false, type: numberType },
        { name: 'right', rest: false, optional: false, type: numberType },
    ],
    returnType: booleanType
} satisfies FunctionType<LLVMIRType>;

export const operators = [

    {
        ...binaryFunction, operator: '+',
        type: 'infix',
        // follow: /(?!\+)/,
        associative: true,
        commutative: true,
        distributive: false,
        transitive: false,
        precedence: 60,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
    },
    {
        ...binaryFunction, operator: '-',
        type: 'infix',
        // follow: /(?!-)/,
        associative: true,
        commutative: true,
        distributive: false,
        transitive: false,
        precedence: 60,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
    },
    {
        ...binaryFunction, operator: '*',
        type: 'infix',
        // follow: /(?!\*)/,
        associative: true,
        commutative: true,
        distributive: true,
        transitive: false,
        precedence: 70,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
    },
    {
        ...binaryFunction, operator: '/',
        type: 'infix',
        // follow: /(?!\/)/,
        associative: true,
        commutative: true,
        distributive: true,
        transitive: false,
        precedence: 70,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
    },
    {
        ...binaryFunction, operator: '%',
        type: 'infix',
        // follow: /(?!%)/,
        associative: false,
        commutative: false,
        distributive: false,
        transitive: false,
        precedence: 70,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
    },
    {
        ...binaryFunction, operator: '&',
        type: 'infix',
        // follow: /(?!&)/,
        associative: true,
        commutative: false,
        distributive: false,
        transitive: false,
        precedence: 30,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
    },
    {
        ...binaryFunction, operator: '|',
        type: 'infix',
        // follow: /(?!\|)/,
        associative: true,
        commutative: false,
        distributive: false,
        transitive: false,
        precedence: 20,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
    },
    {
        ...comparisonFunction, operator: '>',
        type: 'infix',
        // follow: /(?!>)/,
        associative: true,
        commutative: false,
        distributive: false,
        transitive: true,
        precedence: 50,
        associativity: 'left',
        parsingModes: ['expressions'],
    },
    {
        ...comparisonFunction, operator: '>=',
        type: 'infix',
        associative: true,
        commutative: false,
        distributive: false,
        transitive: true,
        precedence: 50,
        associativity: 'left',
        parsingModes: ['expressions']
    },
    {
        ...comparisonFunction, operator: '<',
        type: 'infix',
        // follow: /(?!<)/,
        associative: true,
        commutative: false,
        distributive: false,
        transitive: true,
        precedence: 50,
        associativity: 'left',
        parsingModes: ['expressions']
    },
    {
        ...comparisonFunction, operator: '<=',
        type: 'infix',
        associative: true,
        commutative: false,
        distributive: false,
        transitive: true,
        precedence: 50,
        associativity: 'left',
        parsingModes: ['expressions']
    },
    {
        ...comparisonFunction, operator: '==',
        // follow: /(?!=)/,
        type: 'infix',
        associative: true,
        commutative: true,
        distributive: false,
        transitive: true,
        precedence: 45,
        associativity: 'left',
        parsingModes: ['expressions']
    },
    {
        ...comparisonFunction, operator: '===',
        type: 'infix',
        associative: true,
        commutative: true,
        distributive: false,
        transitive: true,
        precedence: 45,
        associativity: 'left',
        parsingModes: ['expressions']
    },
    {
        ...comparisonFunction, operator: '!=',
        type: 'infix',
        // follow: /(?!=)/,
        associative: true,
        commutative: true,
        distributive: false,
        transitive: true,
        precedence: 45,
        associativity: 'left',
        parsingModes: ['expressions']
    },
    {
        ...comparisonFunction, operator: '!==',
        type: 'infix',
        associative: true,
        commutative: true,
        distributive: false,
        transitive: true,
        precedence: 45,
        associativity: 'left',
        parsingModes: ['expressions']
    },
    {
        ...unaryFunction, operator: '++',
        type: 'suffix',
        precedence: 25,
        associativity: 'left',
        parsingModes: ['expressions'],
        replace(_context, arg: Located & UnaryExpression): Located & ExpressionLite
        {
            return {
                type: ExpressionType.AssignmentExpression,
                left: arg.operand,
                right:
                    {
                        type: ExpressionType.BinaryExpression,
                        operator: '+',
                        left: arg.operand,
                        right: new ConstantExpression(1),
                        loc: { start: arg!.loc.end, end: { ...arg!.loc.end, column: arg!.loc.end.column + 2 } }
                    } as Located & BinaryExpression<ExpressionLite>,
                loc: { start: arg!.loc.end, end: { ...arg!.loc.end, column: arg!.loc.end.column + 2 } }
            } as Located & AssignmentExpression<ExpressionLite>
        }
    },
    {
        ...unaryFunction, operator: '++',
        type: 'prefix',
        precedence: 25,
        associativity: 'right',
        parsingModes: ['expressions'],
        replace(_context, arg: Located & UnaryExpression): Located & ExpressionLite
        {
            return {
                type: ExpressionType.AssignmentExpression,
                left: arg.operand,
                right:
                    {
                        type: ExpressionType.BinaryExpression,
                        operator: '+',
                        left: arg.operand,
                        right: new ConstantExpression(1),
                        loc: { start: arg!.loc.end, end: { ...arg!.loc.end, column: arg!.loc.end.column + 2 } }
                    } as Located & BinaryExpression<ExpressionLite>,
                loc: { start: arg!.loc.end, end: { ...arg!.loc.end, column: arg!.loc.end.column + 2 } }
            } as Located & AssignmentExpression<ExpressionLite>
        }
    },
    {
        ...unaryFunction, operator: '--',
        type: 'suffix',
        precedence: 25,
        associativity: 'left',
        parsingModes: ['expressions'],
        replace(_context, arg: Located & UnaryExpression): Located & ExpressionLite
        {
            return {
                type: ExpressionType.AssignmentExpression,
                left: arg.operand,
                right:
                    {
                        type: ExpressionType.BinaryExpression,
                        operator: '-',
                        left: arg.operand,
                        right: new ConstantExpression(1),
                        loc: { start: arg!.loc.end, end: { ...arg!.loc.end, column: arg!.loc.end.column + 2 } }
                    } as Located & BinaryExpression<ExpressionLite>,
                loc: { start: arg!.loc.end, end: { ...arg!.loc.end, column: arg!.loc.end.column + 2 } }
            } as Located & AssignmentExpression<ExpressionLite>
        }
    },
    {
        ...unaryFunction, operator: '--',
        type: 'prefix',
        precedence: 25,
        associativity: 'right',
        parsingModes: ['expressions'],
        replace(_context, arg: Located & UnaryExpression): Located & ExpressionLite
        {
            return {
                type: ExpressionType.AssignmentExpression,
                left: arg.operand,
                right:
                    {
                        type: ExpressionType.BinaryExpression,
                        operator: '-',
                        left: arg.operand,
                        right: new ConstantExpression(1),
                        loc: { start: arg!.loc.end, end: { ...arg!.loc.end, column: arg!.loc.end.column + 2 } }
                    } as Located & BinaryExpression<ExpressionLite>,
                loc: { start: arg!.loc.end, end: { ...arg!.loc.end, column: arg!.loc.end.column + 2 } }
            } as Located & AssignmentExpression<ExpressionLite>
        }
    },
    {
        ...unaryFunction, operator: '<>',
        type: 'implicit',
        parsingModes: ['expressions'],
        precedence: 0,
        returnType: u32
    },
] satisfies Operator<any>[];