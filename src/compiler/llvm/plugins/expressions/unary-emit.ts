import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { UnaryExpression } from '../../../../parser/expressions/unary-expression.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { Operator } from '../../../semantic/plugins/type-inference/_types.js';
import type { LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { PipelineContext } from '../../../../pipeline/types.js';
import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

type UnaryExpressionWithOverloads = UnaryExpression & {
    overloads?: Operator<any, ExpressionLite>[];
};

function isLLVMIRValue(value: unknown): value is LLVMIRValue
{
    if (typeof value !== 'object' || value === null || !('kind' in value))
        return false;
    switch (value.kind)
    {
        case 'const-int':
        case 'const-float':
        case 'const-bool':
        case 'const-null':
        case 'var':
        case 'ssa':
            return true;
        default:
            return false;
    }
}

export class UnaryExpressionEmitPlugin extends LLVMEmitPlugin<Located & UnaryExpressionWithOverloads>
{
    can_emit(node: LocatedASTNode, _context: PipelineContext<any>): node is Located & UnaryExpressionWithOverloads
    {
        return 'type' in node
            && node.type === ExpressionType.UnaryExpression
            && 'overloads' in node
            && Array.isArray(node.overloads)
            && node.overloads.some(operator => typeof operator.emit === 'function');
    }

    emit(expression: Located & UnaryExpressionWithOverloads, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        const operator = expression.overloads?.find(candidate => typeof candidate.emit === 'function');
        if (!operator?.emit)
            return context.reportRecoverableError(`Unary operator '${expression.operator}' has no LLVM emit handler`, expression.loc);

        const operandResult = walker.emit(expression.operand, context, walker);
        if (!operandResult.success)
            return operandResult;
        if (!isLLVMIRValue(operandResult.output))
            return context.reportRecoverableError(`Operand of '${expression.operator}' did not produce an LLVM value`, expression.loc);

        // Emitting an identifier already loads it from its stack slot, so only a
        // `var` value (not yet loaded) still refers to the variable's storage.
        const isVariableReference = operandResult.output.kind === 'var';
        const emitted = operator.emit(context, operandResult.output, expression.operand, { isVariableReference });
        if (!isLLVMIRValue(emitted))
        {
            if (typeof emitted === 'object'
                && emitted !== null
                && 'error' in emitted
                && typeof emitted.error === 'string')
                return context.reportRecoverableError(emitted.error, expression.loc);
            return context.reportRecoverableError(`Unary operator '${expression.operator}' did not produce an LLVM value`, expression.loc);
        }

        return context.pass(emitted);
    }
}
