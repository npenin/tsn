import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { BinaryExpression } from '../../../../parser/expressions/binary-expression.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import { i1Type, type LLVMIRFunctionType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { getInferredLLVMType } from './inferred-type.js';

export class LLVMTypeInferenceTripleEquals
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & BinaryExpression<Located & ExpressionLite>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>
        ('llvmInferType',
            function (expression: LocatedASTNode): expression is Located & BinaryExpression<Located & ExpressionLite>
            {
                return 'type' in expression && expression.type === ExpressionType.BinaryExpression;
            },
            function (
                this: LLVMTypeInferenceTripleEquals,
                expression: Located & (BinaryExpression<Located & ExpressionLite>),
                context: LLVMTypeInferenceContext,
                walker: LLVMTypeInferenceAnalyzer
            ): PipelineRunResult<LocatedASTNode> 
            {
                const left = walker.llvmInferType(expression.left, context, walker);
                const right = walker.llvmInferType(expression.right, context, walker);

                augmentResults(context, left);
                augmentResults(context, right);
                if (!context.success)
                    context;

                let inferredType = getInferredLLVMType(context, expression);
                if (!inferredType && expression.operator === '=')
                    inferredType = getInferredLLVMType(context, expression.left)
                        ?? getInferredLLVMType(context, expression.right);
                if (!inferredType && ['==', '===', '!=', '!==', '<', '<=', '>', '>=', '&&', '||'].includes(expression.operator))
                    inferredType = { kind: 'native', native: i1Type };
                if (!inferredType && ['+', '-', '*', '/', '%', '**', '&', '|', '^', '<<', '>>', '>>>'].includes(expression.operator))
                {
                    const leftType = getInferredLLVMType(context, expression.left);
                    const rightType = getInferredLLVMType(context, expression.right);
                    const leftNative = leftType?.kind === 'native' ? leftType.native : undefined;
                    const rightNative = rightType?.kind === 'native' ? rightType.native : undefined;
                    const nativeType = walker.resolveNumericType(leftNative, rightNative);
                    if (nativeType)
                        inferredType = { kind: 'native', native: nativeType };
                }

                if (!inferredType && context.findOverload)
                {
                    // const operator = context.findOverload(expression, LLVMTypeInferenceBinaryExpressionWalkerPlugin.operators.filter(op => expression.operator == op.operator), expression.left, expression.right);
                    // if (!operator)
                    //     return context.reportRecoverableError('Could not find an overload for operator ' + expression.operator + `(${JSON.stringify(context.getType(expression.left))}, ${JSON.stringify(context.getType(expression.right))})`)
                    // context.setType(expression, operator.returnType)
                }
                if (!inferredType)
                    return context.reportRecoverableError(`Could not infer type for binary expression '${expression.operator}'`, expression.loc);
                context.setType(expression, inferredType);
                return context;
            }, { precedence: 10 }) {

    static readonly operators: ({ operator: string } & LLVMIRFunctionType)[] = []

}
