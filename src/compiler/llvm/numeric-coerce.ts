import type { LLVMIRType, LLVMIRValue } from '../../llvm-adapter/llvm-ir-ast.js';
import type { LLVMCodeGenContext } from './codeGenContext.js';
import { coercePlain } from './numeric-convert.js';
import { boxingEnabled, boxValue, isValuePointer, unboxValue } from './plugins/value-emit.js';

/** Implicit conversion shared by binary ops and calls: numeric widening / narrowing, pointer casts and the `any` boundary. */
export function coerceNumeric(value: LLVMIRValue, targetType: LLVMIRType, context: LLVMCodeGenContext): LLVMIRValue | undefined
{
    // `any` / `unknown` boundary: box a typed value going in, unbox one coming out
    if (boxingEnabled(context) && isValuePointer(targetType) !== isValuePointer(value.type) && value.type.kind !== 'opaque' && targetType.kind !== 'opaque')
        return isValuePointer(targetType) ? boxValue(context, value) : unboxValue(context, value, targetType);
    // the `undefined` literal (an int sentinel) becomes the target type's own `undefined`: NaN for a double, not -1.0
    if ((value as { undefinedLiteral?: boolean }).undefinedLiteral && (targetType.kind === 'double' || targetType.kind === 'float'))
        return { kind: 'const-float', value: NaN, type: targetType };
    return coercePlain(value, targetType, context);
}
