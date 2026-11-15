import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import { discriminantNarrow } from '../../semantic/plugins/type-inference/_narrowing.js';
import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import { CallExpression, ExpressionType } from "../../../parser/expressions/index.js";
import { ArrayClassType, StringClassType, type Type, type ClassType, type FunctionType, type Operator } from "../../semantic/plugins/type-inference/_types.js";
import type { LLVMCodeGenContext } from "../../llvm/codeGenContext.js";
import { emitECMAScriptStringToCString } from "../../llvm/plugins/operators/ecmascript-string-cstring.js";
import { ECMAScriptString } from "./string.js";

/** Compile-time type of the `ECMAScriptString` runtime class (as referenced by lowered string calls). */
export const ecmascriptStringType: ClassType<LLVMIRType> = {
    kind: 'class',
    name: 'ECMAScriptString',
    superClass: undefined,
    interfaces: [],
    instanceType: { kind: 'object', properties: new Map(), callSignatures: [] },
    staticType: { kind: 'object', properties: new Map(), callSignatures: [] },
    constructors: [],
};
ecmascriptStringType.staticType.properties.set('concat', {
    optional: false,
    readonly: true,
    type: {
        kind: 'function',
        parameters: [{
            name: 'others',
            optional: false,
            rest: true,
            type: {
                kind: 'typeRef',
                name: 'Array<ECMAScriptString>',
                base: ArrayClassType,
                typeArgs: [ecmascriptStringType],
            },
        }],
        returnType: ecmascriptStringType,
    },
});

for (const name of ['equals', 'notEquals'])
    ecmascriptStringType.staticType.properties.set(name, {
        optional: false,
        readonly: true,
        type: {
            kind: 'function',
            parameters: [
                { name: 'left', optional: false, rest: false, type: ecmascriptStringType },
                { name: 'right', optional: false, rest: false, type: ecmascriptStringType },
            ],
            returnType: { kind: 'primitive', name: 'boolean' },
        },
    });

function emitStringToCString(context: unknown, value: unknown, options: unknown)
{
    const isVariableReference = typeof options === 'object'
        && options !== null
        && 'isVariableReference' in options
        && options.isVariableReference === true;
    return emitECMAScriptStringToCString(value, context as LLVMCodeGenContext, isVariableReference);
}

const binaryStringFunction = {
    kind: 'function',
    parameters: [
        { name: 'left', rest: false, optional: false, type: { kind: 'primitive', name: 'string' } },
        { name: 'right', rest: false, optional: false, type: { kind: 'primitive', name: 'any' } },
    ],
    returnType: { kind: 'primitive', name: 'string' }
} satisfies FunctionType<LLVMIRType>;

const stringEquality = (operator: string, runtimeMethod: 'equals' | 'notEquals', leftType: Type<any>, rightType: Type<any>): Operator<any, ExpressionLite> => ({
    kind: 'function',
    operator,
    tokenType: 'operator',
    type: 'infix',
    associative: false,
    commutative: false,
    distributive: false,
    precedence: 45,
    associativity: 'left',
    parsingModes: ['expressions'],
    parameters: [
        { name: 'left', rest: false, optional: false, type: leftType },
        { name: 'right', rest: false, optional: false, type: rightType },
    ],
    returnType: { kind: 'primitive', name: 'boolean' },
    // `x.kind === 'lit'` narrows a discriminated union `x`
    narrow: (l, r, lk, rk, lookup, resolve) => discriminantNarrow(operator.startsWith('!'), l, r, lk, rk, lookup, resolve),
    replace(_context, left: ExpressionLite, right: ExpressionLite)
    {
        return {
            type: ExpressionType.CallExpression,
            arguments: [left, right],
            optional: false,
            source: { type: ExpressionType.ConstantExpression, value: ECMAScriptString },
            method: { type: ExpressionType.ConstantExpression, value: runtimeMethod },
        } as CallExpression<any, any>;
    },
});

export const operators: Operator<any, ExpressionLite>[] = [
    // a declared `string` is the `String` class; a literal is the primitive
    ...[{ kind: 'primitive', name: 'string' } as Type<any>, StringClassType as Type<any>].flatMap(leftType =>
        [{ kind: 'primitive', name: 'string' } as Type<any>, StringClassType as Type<any>].flatMap(rightType => [
            stringEquality('===', 'equals', leftType, rightType),
            stringEquality('==', 'equals', leftType, rightType),
            stringEquality('!==', 'notEquals', leftType, rightType),
            stringEquality('!=', 'notEquals', leftType, rightType),
        ])),
    ...[{ kind: 'primitive', name: 'string' } as Type<any>, StringClassType as Type<any>].map((leftType): Operator<any, ExpressionLite> => ({
        ...binaryStringFunction,
        parameters: [
            { name: 'left', rest: false, optional: false, type: leftType },
            binaryStringFunction.parameters[1]!,
        ],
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
                // diagnostics about the synthesized call point at the operand
                loc: (left as { loc?: unknown }).loc,
                source: { type: ExpressionType.ConstantExpression, value: ECMAScriptString },
                method: {
                    type: ExpressionType.ConstantExpression,
                    value: 'concat'
                }
            } as CallExpression<any, any>;
        }
    })),
    {
        // ECMAScriptString instance -> cstring (same runtime representation as `string`)
        kind: 'function',
        type: 'implicit',
        parameters: [
            { name: 'this', rest: false, optional: false, type: ecmascriptStringType },
        ],
        returnType: { kind: 'native', native: { kind: 'cstring' } },
        operator: '<>',
        tokenType: 'operator',
        precedence: 0,
        parsingModes: ['expressions'],
        emit(context, value, _expression, options)
        {
            return emitStringToCString(context, value, options);
        },
    },
    {
        // `String` class instance (the type a specialized generic gives to `T = string`) -> cstring
        kind: 'function',
        type: 'implicit',
        parameters: [
            { name: 'this', rest: false, optional: false, type: StringClassType as Type<any> },
        ],
        returnType: { kind: 'native', native: { kind: 'cstring' } },
        operator: '<>',
        tokenType: 'operator',
        precedence: 0,
        parsingModes: ['expressions'],
        emit(context, value, _expression, options)
        {
            return emitStringToCString(context, value, options);
        },
    },
    {
        // string -> cstring (e.g. when passing a string to a libc function)
        kind: 'function',
        type: 'implicit',
        parameters: [
            { name: 'this', rest: false, optional: false, type: { kind: 'primitive', name: 'string' } },
        ],
        returnType: { kind: 'native', native: { kind: 'cstring' } },
        operator: '<>',
        tokenType: 'operator',
        precedence: 0,
        parsingModes: ['expressions'],
        emit(context, value, _expression, options)
        {
            return emitStringToCString(context, value, options);
        },
    },
    {
        kind: 'function',
        type: 'implicit',
        parameters: [
            { name: 'this', rest: false, optional: false, type: { kind: 'native', native: { kind: 'cstring' } } },
        ],
        returnType: { kind: 'primitive', name: 'string' },
        operator: '<>',
        tokenType: 'operator',
        precedence: 0,
        parsingModes: ['expressions']
    },
];