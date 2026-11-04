import { i16Type, i32Type, i64Type, i8Type, nextLabel, u64Type, type LLVMIRBasicBlock, type LLVMIRStructType, type LLVMIRType, type LLVMIRValue } from "../../../llvm-adapter/llvm-ir-ast.js";
import { nextSSA } from "../../../llvm-adapter/ssa.js";

export const JsValues = {
    double: { kind: 'const-int', value: 0x7FF0_0000_0000_0000, type: i64Type } as const,
    undefined: { kind: 'const-int', value: 0x7FF8_0000_0000_0000, type: i64Type } as const,
    null: { kind: 'const-int', value: 0x7FF8_0100_0000_0000, type: i64Type } as const,
    true: { kind: 'const-int', value: 0x7FF8_0200_0000_0001, type: i64Type } as const,
    false: { kind: 'const-int', value: 0x7FF8_0200_0000_0000, type: i64Type } as const,
    object: { kind: 'const-int', value: 0x7FF8_0300_0000_0000, type: i64Type } as const,
    string: { kind: 'const-int', value: 0x7FF8_0400_0000_0000, type: i64Type } as const,
    symbol: { kind: 'const-int', value: 0x7FF8_0500_0000_0000, type: i64Type } as const,
    int: { kind: 'const-int', value: 0x7FF8_0600_0000_0000, type: i64Type } as const,
    bigint: { kind: 'const-int', value: 0x7FF8_0700_0000_0000, type: i64Type } as const,
    float: { kind: 'const-int', value: 0x7FF8_0800_0000_0000, type: i64Type } as const,
}

export const uint8TypedArray: LLVMIRStructType = {
    kind: 'struct',
    name: 'TypedArray',
    fields: new Map<string, LLVMIRType>([
        ['length', i64Type],
        ['data', { kind: 'ptr', to: i8Type }],
    ])
};

export const uint16TypedArray: LLVMIRStructType = {
    kind: 'struct',
    name: 'TypedArray',
    fields: new Map<string, LLVMIRType>([
        ['length', i64Type],
        ['data', { kind: 'ptr', to: i16Type }],
    ])
};

export const uint32TypedArray: LLVMIRStructType = {
    kind: 'struct',
    name: 'TypedArray',
    fields: new Map<string, LLVMIRType>([
        ['length', i64Type],
        ['data', { kind: 'ptr', to: i32Type }],
    ])
};

const stringStruct: LLVMIRStructType = {
    kind: 'struct',
    name: 'String',
    fields: new Map<string, LLVMIRType>([
        ['length', u64Type],
        ['data', { kind: 'ptr', to: uint8TypedArray }],
    ])
};

const propertyStruct: LLVMIRStructType = {
    kind: 'struct',
    name: 'Property',
    fields: new Map<string, LLVMIRType>([
        ['key', i64Type],
        ['value', i64Type],
    ])
};

const propertyMapStruct: LLVMIRStructType = {
    kind: 'struct',
    name: 'PropertyMap',
    fields: new Map<string, LLVMIRType>([
        ['count', i64Type],
        ['properties', { kind: 'ptr', to: { kind: 'ptr', to: propertyStruct } }],
    ])
};

const objectStruct: LLVMIRStructType = {
    kind: 'struct',
    name: 'Object',
    fields: new Map<string, LLVMIRType>()
};
objectStruct.fields.set('prototype', { kind: 'ptr', to: objectStruct });
objectStruct.fields.set('properties', { kind: 'ptr', to: propertyMapStruct });

export const object = {
    struct: objectStruct,
    new(block: LLVMIRBasicBlock, type: LLVMIRType): LLVMIRValue
    {
        const result = nextSSA();
        block.instructions.push({
            kind: 'alloca',
            type: objectStruct,
            result
        });
        block.instructions.push({
            kind: 'store',
            value: { kind: 'const-int', value: 0, type: { kind: 'ptr', to: objectStruct } },
            ptr: { kind: 'ssa', name: result, type: { kind: 'ptr', to: objectStruct } }
        });
        return { kind: 'ssa', name: result, type };
    },
    setPrototype(block: LLVMIRBasicBlock, obj: LLVMIRValue, prototype: LLVMIRValue)
    {
        const protoPtr = nextSSA();
        block.instructions.push({
            kind: 'gep',
            result: protoPtr,
            type: { kind: 'ptr', to: objectStruct },
            ptr: obj,
            indices: [
                { kind: 'const-int', value: 0, type: i32Type },
                { kind: 'const-int', value: 0, type: i32Type },
            ]
        }, {
            kind: 'store',
            value: prototype,
            ptr: { kind: 'ssa', name: protoPtr, type: { kind: 'ptr', to: objectStruct } }
        });
    }
};

export function unbox(block: LLVMIRBasicBlock, value: LLVMIRValue): LLVMIRValue
{
    const exponent = nextSSA();
    block.instructions.push({
        kind: 'binop',
        op: 'and',
        result: exponent,
        type: i64Type,
        left: value,
        right: JsValues.double
    });
    const isNumber = nextSSA();
    block.instructions.push({
        kind: 'icmp',
        cond: 'ne',
        result: isNumber,
        type: i64Type,
        left: { kind: 'ssa', name: exponent, type: i64Type },
        right: JsValues.double
    });
    const unboxLabel = nextLabel('unbox_number');
    const throwTypeErrorLabel = nextLabel('throw_type_error');
    const numberValue = nextSSA();
    block.instructions.push({
        kind: 'condbr',
        condition: { kind: 'ssa', name: isNumber, type: i64Type },
        thenLabel: unboxLabel,
        elseLabel: throwTypeErrorLabel
    }, {
        kind: 'label',
        text: throwTypeErrorLabel
    }, {
        kind: 'alloca',
        result: nextSSA(),
        type: { kind: 'struct', name: 'TypeError', fields: new Map<string, LLVMIRType>() },
    }, {
        kind: 'label',
        text: unboxLabel
    });

    return { kind: 'ssa', name: numberValue, type: i64Type };
}