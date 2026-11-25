import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { BinaryExpression } from '../../../../parser/expressions/binary-expression.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import { i1Type, type LLVMIRFunctionType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { getInferredLLVMType, lowerSemanticType } from './inferred-type.js';
import type { Operator, Type } from '../../../semantic/plugins/type-inference/_types.js';
import type { TypeInferenceContext } from '../../../semantic/index.js';

export class LLVMTypeInferenceBinaryExpressionWalkerPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & BinaryExpression<Located & ExpressionLite>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>
        ('llvmInferType',
            function (expression: LocatedASTNode): expression is Located & BinaryExpression<Located & ExpressionLite>
            {
                return 'type' in expression && expression.type === ExpressionType.BinaryExpression;
            },
            function (
                this: LLVMTypeInferenceBinaryExpressionWalkerPlugin,
                expression: Located & (BinaryExpression<Located & ExpressionLite>) & { overloads?: Operator<any, ExpressionLite>[] },
                context: LLVMTypeInferenceContext,
                walker: LLVMTypeInferenceAnalyzer
            ): PipelineRunResult<LocatedASTNode> 
            {
                if (expression.operator === 'as')
                {
                    const left = walker.llvmInferType(expression.left, context, walker);
                    augmentResults(context, left);
                    if (!context.success)
                        return context;

                    const semanticContext = context.executedPhases.inferType as TypeInferenceContext<LLVMIRType> | undefined;
                    const targetSemanticType = semanticContext?.getType(expression)
                        ?? semanticContext?.getType(expression.right)
                        ?? ('internalType' in expression.right ? expression.right.internalType as Type<LLVMIRType> : undefined);
                    const targetType = lowerSemanticType(targetSemanticType, context);
                    if (!targetType)
                        return context.reportRecoverableError('Could not infer type for cast expression', expression.loc);

                    // only a literal is retyped; a runtime operand keeps its own type and is converted at emit time
                    const leftType = context.getType(expression.left);
                    const leftNative = leftType?.kind === 'native' ? leftType.native : undefined;
                    if (expression.left.type === ExpressionType.ConstantExpression || !leftNative || leftNative.kind === 'opaque')
                        context.setType(expression.left, targetType);
                    context.setType(expression, targetType);
                    return context;
                }

                if (expression.operator === 'instanceof')
                {
                    // the right operand is a class name (a type), only the tested value is inferred
                    augmentResults(context, walker.llvmInferType(expression.left, context, walker));
                    context.setType(expression, { kind: 'native', native: i1Type });
                    return context;
                }

                const semanticContext = context.executedPhases.inferType as TypeInferenceContext<LLVMIRType> | undefined;
                const semanticOperators = expression.overloads
                    ?? semanticContext?.operators.getAllForSymbol(expression.operator);
                const hasSemanticOperandTypes = !!semanticContext?.getType(expression.left)
                    && !!semanticContext.getType(expression.right);
                let semanticOperator: Operator<LLVMIRType, ExpressionLite> | undefined = undefined;
                if (hasSemanticOperandTypes && semanticContext?.findOverloadOf && semanticOperators?.length)
                    semanticOperator = semanticContext.findOverloadOf(expression, semanticOperators, [expression.left, expression.right]) as Operator<LLVMIRType, ExpressionLite>;
                if (semanticOperator?.llvmInferType)
                {
                    const inferHook = semanticOperator.llvmInferType as unknown as (context: unknown, left: unknown, right: unknown) => unknown;
                    const replacement = inferHook(context, expression.left, expression.right) as LocatedASTNode;
                    if (replacement !== expression)
                        return walker.llvmInferType(replacement, context, walker);
                }

                const left = walker.llvmInferType(expression.left, context, walker);
                const right = walker.llvmInferType(expression.right, context, walker);

                augmentResults(context, left);
                augmentResults(context, right);
                if (!context.success)
                    return context;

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
            }) {

    static readonly operators: ({ operator: string } & LLVMIRFunctionType)[] = []

}
