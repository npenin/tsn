/**
 * Ternary Operator Emit Plugin
 * Handles: condition ? trueValue : falseValue
 * Emits LLVM select instruction
 */

import { type CompilerResult, LLVMEmitPlugin } from '../../emit-plugin.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { TernaryExpression } from '../../../../parser/expressions/ternary-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { isValue, type LLVMIRSelect, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located } from '../../../../shared/extensions.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';

export class TernaryEmitPlugin extends LLVMEmitPlugin<Located & TernaryExpression<any>>
{
    readonly pluginTypes = ['emit'] as const;

    can_emit(expression: ExpressionLite | Statement | Type<any>): expression is TernaryExpression<any>
    {
        return 'type' in expression
            && expression.type === ExpressionType.TernaryExpression;
    }

    emit(expression: TernaryExpression<any>, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        const condition = walker.emit(expression.first, context, walker);
        if (!condition.success)
            return condition;
        if (!isValue(condition.output))
            throw new Error('Expected condition to be an SSA value');

        // Emit the true branch
        const trueValue = walker.emit(expression.second, context, walker);
        if (!trueValue.success)
            return trueValue;
        if (!isValue(trueValue.output))
            throw new Error('Expected true branch to be an SSA value');

        // Emit the false branch
        const falseValue = walker.emit(expression.third, context, walker);
        if (!falseValue.success)
            return falseValue;
        if (!isValue(falseValue.output))
            throw new Error('Expected false branch to be an SSA value');

        // Get the result type from the true branch (both branches should have same type)
        const resultType = context.getType(expression);
        if (!resultType)
        {
            return context.reportRecoverableError('Unable to determine type of ternary expression');
        }

        // Generate select instruction: select i1 condition, type trueVal, type falseVal
        const ssa = context.nextSSA();

        const selectInstruction: LLVMIRSelect = {
            kind: 'select',
            result: ssa,
            condition: condition.output,
            trueValue: trueValue.output,
            falseValue: falseValue.output,
            type: resultType
        };
        context.currentBlock!.instructions.push(selectInstruction);

        return context.pass(selectInstruction);
    }
}
