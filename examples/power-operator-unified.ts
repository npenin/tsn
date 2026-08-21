/**
 * Example: Power Operator (**) using the unified operator plugin system
 * 
 * This single class handles:
 * - Parsing: recognizes `a ** b` syntax
 * - Code generation: emits LLVM IR for power operation
 * - Type inference: infers result type from operands
 */

import { InfixOperatorPlugin } from '../src/compiler/plugins/operators/operator-base.js';
import type { BinaryExpression } from '../src/parser/expressions/binary-expression.js';
import type { ExpressionLite } from '../src/parser/expressions/expression.js';
import type { CodeGenContext } from '../src/shared/CodeGenContext.js';
import type { ISemanticContext } from '../src/shared/ISemanticContext.js';
import type { CompilerType } from '../src/parser/types.js';
import type { LLVMType } from '../src/llvm-adapter/ir.js';
import { BuiltinTypes } from '../src/parser/types.js';
import { LLVMCodeGenContext } from '../src/compiler/index.js';

export class PowerOperatorPlugin extends InfixOperatorPlugin<LLVMType>
{
    constructor()
    {
        super('**', 30, 'right'); // High precedence, right-associative
    }

    /**
     * Code generation: emit LLVM IR for power operation
     */
    emit(
        expression: BinaryExpression<ExpressionLite>,
        context: LLVMCodeGenContext
    ): string | undefined
    {
        const left = context.emitExpression(expression.left);
        const right = context.emitExpression(expression.right);

        if (left === undefined || right === undefined)
        {
            return undefined;
        }

        const type = context.getType(expression)?.internalType ?? 'i32';
        const ssa = context.nextSSA();

        // For floating point, use llvm.pow intrinsic
        if (type === 'f32' || type === 'f64')
        {
            context.currentBlock!.emit(`${ssa} = call ${type} @llvm.pow.${type}(${type} ${left}, ${type} ${right})`);
        }
        // For integers, use a custom powi function (would need to be declared)
        else
        {
            context.currentBlock!.emit(`${ssa} = call ${type} @powi(${type} ${left}, ${type} ${right})`);
        }

        return ssa;
    }

    /**
     * Type inference: result type matches operand types (with numeric promotion)
     */
    inferType(
        expression: BinaryExpression<ExpressionLite>,
        context: ISemanticContext<LLVMType>,
        composer?: any
    ): CompilerType<LLVMType> | undefined
    {
        const leftType = context.getType(expression.left);
        const rightType = context.getType(expression.right);

        // Promote to floating point if either operand is floating point
        if (leftType?.internalType === 'f64' || rightType?.internalType === 'f64')
        {
            return BuiltinTypes.f64 as CompilerType<LLVMType>;
        }
        if (leftType?.internalType === 'f32' || rightType?.internalType === 'f32')
        {
            return BuiltinTypes.f32 as CompilerType<LLVMType>;
        }

        // Otherwise use integer type
        return leftType ?? rightType ?? BuiltinTypes.i32 as CompilerType<LLVMType>;
    }
}

/**
 * Example usage:
 * 
 * const loader = new ExtensionLoader(parser);
 * loader.registerPlugin(new PowerOperatorPlugin());
 * 
 * // Now the plugin is automatically registered for:
 * // - Parsing: parser recognizes `**` operator
 * // - Emission: emitPlugins generates LLVM IR
 * // - Type inference: astWalkers infers types
 * 
 * // Example code:
 * const result = compiler.compile('let x = 2 ** 8;'); // 2^8 = 256
 */
