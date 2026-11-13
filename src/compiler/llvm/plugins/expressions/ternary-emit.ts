/**
 * Ternary Operator Emit Plugin
 * Handles: condition ? trueValue : falseValue
 * Emits LLVM select instruction
 */

import { emitTruthiness } from '../../truthiness.js';
import { type CompilerResult, LLVMEmitPlugin } from '../../emit-plugin.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { TernaryExpression } from '../../../../parser/expressions/ternary-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { i1Type, isValue, type LLVMIRICmp, type LLVMIRSelect, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { coerceNumeric } from '../../numeric-coerce.js';
import type { Located } from '../../../../shared/extensions.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';

export class TernaryEmitPlugin extends LLVMEmitPlugin<Located & TernaryExpression<any>>
{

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
            return context.reportRecoverableError('Ternary condition did not produce an LLVM value', expression.first.loc);

        const isNullishCoalescing = expression.first === expression.second;
        let conditionValue = condition.output;
        let trueValue: LLVMIRValue;

        if (isNullishCoalescing)
        {
            trueValue = condition.output;
            const present = context.nextSSA();
            const operandType = condition.output.type;
            if (operandType.kind === 'double' || operandType.kind === 'float')
                // `undefined` for a number is NaN: present = ordered
                context.currentBlock!.instructions.push({ kind: 'fcmp', result: present, type: operandType, cond: 'ord', left: condition.output, right: condition.output });
            else
            {
                const missingValue: LLVMIRValue = operandType.kind === 'ptr'
                    ? { kind: 'const-null', type: operandType }
                    : { kind: 'const-int', value: -1, type: operandType };
                const presentCheck: LLVMIRICmp = { kind: 'icmp', result: present, type: operandType, cond: 'ne', left: condition.output, right: missingValue };
                context.currentBlock!.instructions.push(presentCheck);
            }
            conditionValue = { kind: 'ssa', name: present, type: i1Type };
        } else
        {
            // any value is a condition (JS truthiness)
            const truthy = emitTruthiness(condition.output, context);
            if (!truthy)
                return context.reportRecoverableError('Ternary condition must have boolean type', expression.first.loc);
            conditionValue = truthy;

            const emittedTrueValue = walker.emit(expression.second, context, walker);
            if (!emittedTrueValue.success)
                return emittedTrueValue;
            if (!isValue(emittedTrueValue.output))
                return context.reportRecoverableError('Ternary true branch did not produce an LLVM value', expression.second.loc);
            trueValue = emittedTrueValue.output;
        }

        const falseValue = walker.emit(expression.third, context, walker);
        if (!falseValue.success)
            return falseValue;
        if (!isValue(falseValue.output))
            return context.reportRecoverableError('Ternary false branch did not produce an LLVM value', expression.third.loc);

        let resultType = context.getType(expression);
        if (!resultType)
            return context.reportRecoverableError('Unable to determine type of ternary expression');

        // Branches of different numeric types (e.g. `0 - x` with a double `x`) share the floating-point one.
        const isFloat = (t: { kind: string }): boolean => t.kind === 'float' || t.kind === 'double';
        const floatBranch = [trueValue, falseValue.output].find(v => isFloat(v.type));
        if (floatBranch && !isFloat(resultType))
            resultType = floatBranch.type;
        if (trueValue.type.kind !== resultType.kind)
            trueValue = coerceNumeric(trueValue, resultType, context) ?? trueValue;
        const falseOutput = falseValue.output.type.kind !== resultType.kind
            ? coerceNumeric(falseValue.output, resultType, context) ?? falseValue.output
            : falseValue.output;

        const ssa = context.nextSSA();
        const selectInstruction: LLVMIRSelect = {
            kind: 'select',
            result: ssa,
            condition: conditionValue,
            trueValue,
            falseValue: falseOutput,
            type: resultType,
        };
        context.currentBlock!.instructions.push(selectInstruction);

        return context.pass({ kind: 'ssa', name: ssa, type: resultType });
    }
}
