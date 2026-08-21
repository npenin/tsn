import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import { booleanType, type FunctionType, type Operator } from "../../semantic/plugins/type-inference/_types.js";

const binaryFunction = {
    kind: 'function',
    params: [
        { name: 'left', rest: false, optional: false, type: booleanType },
        { name: 'right', rest: false, optional: false, type: booleanType },
    ],
    returnType: booleanType
} satisfies FunctionType<LLVMIRType>;

const unaryFunction = {
    kind: 'function',
    params: [
        { name: 'operand', rest: false, optional: false, type: booleanType },
    ],
    returnType: booleanType
} satisfies FunctionType<LLVMIRType>;

export const operators = [
    {
        ...binaryFunction, operator: '&&',
        type: 'infix',
        associative: true,
        commutative: true,
        distributive: false,
        precedence: 15,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
        shortCircuit: 'whenTrue',
    },
    {
        ...binaryFunction, operator: '||',
        type: 'infix',
        associative: true,
        commutative: true,
        distributive: false,
        precedence: 10,
        associativity: 'left',
        parsingModes: ['expressions'],
        assignable: true,
        shortCircuit: 'whenFalse',
    },
    {
        ...unaryFunction, operator: '!',
        type: 'prefix',
        precedence: 90,
        associativity: 'right',
        parsingModes: ['expressions']
    }
] satisfies Operator<LLVMIRType>[];