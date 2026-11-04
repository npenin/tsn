import type { LLVMIRType } from "../../../llvm-adapter/llvm-ir-ast.js";
import { booleanType, type FunctionType, type Operator } from "../../semantic/plugins/type-inference/_types.js";
import { invertFacts, factsOf, wrapNarrow } from "../../semantic/plugins/type-inference/_narrowing.js";
import type { ExpressionLite } from "../../../parser/expressions/index.js";
import { TokenType } from "../../../language-service.js";

const binaryFunction = {
    kind: 'function',
    parameters: [
        { name: 'left', rest: false, optional: false, type: booleanType },
        { name: 'right', rest: false, optional: false, type: booleanType },
    ],
    returnType: booleanType
} satisfies FunctionType<LLVMIRType>;

const unaryFunction = {
    kind: 'function',
    parameters: [
        { name: 'operand', rest: false, optional: false, type: booleanType },
    ],
    returnType: booleanType
} satisfies FunctionType<LLVMIRType>;

export const operators = [
    {
        ...binaryFunction,
        operator: '&&',
        tokenType: 'operator',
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
        tokenType: 'operator',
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
        tokenType: 'operator',
        type: 'prefix',
        precedence: 90,
        associativity: 'right',
        parsingModes: ['expressions'],
        narrow: (operandType) =>
        {
            const facts = factsOf(operandType);
            return facts.length ? wrapNarrow(booleanType, invertFacts(facts)) : undefined;
        },
    }
] satisfies Operator<LLVMIRType, ExpressionLite>[];