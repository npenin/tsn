import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { LLVMCodeGenContext } from '../compiler/llvm/codeGenContext.js';
import { findJSValueMixes } from '../compiler/llvm/jsvalue-check.js';
import { fromSlot, toSlot } from '../compiler/llvm/plugins/slots.js';
import { f64Type, i8Type, jsValueType, type LLVMIRInstruction, type LLVMIRModule, type LLVMIRType, type LLVMIRValue } from '../llvm-adapter/llvm-ir-ast.js';

const address: LLVMIRType = { kind: 'ptr', to: i8Type };
const value = (type: LLVMIRType): LLVMIRValue => ({ kind: 'ssa', name: 'v', type });

describe('JSValue type', () =>
{
    const convert = (conversion: (context: LLVMCodeGenContext) => LLVMIRValue | undefined) =>
    {
        const instructions: LLVMIRInstruction[] = [];
        let next = 0;
        const result = conversion({ currentBlock: { instructions }, nextSSA: () => `t${next++}` } as unknown as LLVMCodeGenContext);
        return { type: result?.type, instructions: instructions.length };
    };

    it('turns an address into a value and back without an instruction, changing only the type', () =>
    {
        assert.deepEqual(convert(context => toSlot(context, value(address))), { type: jsValueType, instructions: 0 });
        assert.deepEqual(convert(context => fromSlot(context, value(jsValueType), address)), { type: address, instructions: 0 });
    });

    it('is what a number is boxed into', () =>
    {
        assert.deepEqual(convert(context => toSlot(context, value(f64Type))).type, jsValueType);
    });

    it('is reported where it meets an address without a conversion', () =>
    {
        const taking = (type: LLVMIRType) => ({ kind: 'function', name: 'take', returnType: { kind: 'void' }, parameters: [{ name: 'x', type }], blocks: [] });
        const passing = (parameter: LLVMIRType, argument: LLVMIRType) => findJSValueMixes({
            functions: [taking(parameter), {
                kind: 'function', name: 'main', returnType: { kind: 'void' }, parameters: [],
                blocks: [{ instructions: [{ kind: 'call', func: { kind: 'var', name: '@take' }, args: [value(argument)], type: { kind: 'void' } }] }],
            }],
        } as unknown as LLVMIRModule);

        assert.deepEqual(passing(jsValueType, address), [{ in: 'main', what: 'argument', of: 'take', expected: 'JSValue' }]);
        assert.deepEqual(passing(address, jsValueType), [{ in: 'main', what: 'argument', of: 'take', expected: 'ptr' }]);
        assert.deepEqual(passing(jsValueType, jsValueType), []);
        assert.deepEqual(passing(address, address), []);
    });
});
