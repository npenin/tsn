import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { LLVMCodeGenContext } from '../compiler/llvm/codeGenContext.js';
import { fromSlot, toSlot } from '../compiler/llvm/plugins/slots.js';
import { f64Type, i8Type, jsValueType, type LLVMIRInstruction, type LLVMIRType, type LLVMIRValue } from '../llvm-adapter/llvm-ir-ast.js';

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
});
