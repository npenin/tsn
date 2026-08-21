import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { BinaryExpression } from '../../../../parser/expressions/binary-expression.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i1Type, isLLVMType, type LLVMIRFunctionType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';
import { operators } from '../../../plugins/ecmascript-base/string.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { TypeInferenceBinaryExpressionWalkerPlugin as ASTTypeInferenceBinaryExpressionWalkerPlugin } from '../../../semantic/plugins/type-inference/binary.js';

export class TypeInferenceBinaryExpressionWalkerPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & BinaryExpression<Located & ExpressionLite>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer>
        ('llvmInferType',
            function (expression: LocatedASTNode): expression is Located & BinaryExpression<Located & ExpressionLite>
            {
                return 'type' in expression && expression.type === ExpressionType.BinaryExpression;
            },
            function (
                this: TypeInferenceBinaryExpressionWalkerPlugin,
                expression: Located & (BinaryExpression<Located & ExpressionLite>),
                context: LLVMTypeInferenceContext,
                walker: TypeInferenceAnalyzer
            ): PipelineRunResult<LocatedASTNode> 
            {
                const left = walker.llvmInferType(expression.left, context, walker);
                const right = walker.llvmInferType(expression.right, context, walker);

                augmentResults(context, left);
                augmentResults(context, right);
                if (!context.success)
                    context;

                let inferredType: Type<LLVMIRType> | undefined;

                // throw new Error('Not implemented');
                if (context.findOverload)
                {
                    // const operator = context.findOverload(expression, TypeInferenceBinaryExpressionWalkerPlugin.operators.filter(op => expression.operator == op.operator), expression.left, expression.right);
                    // if (!operator)
                    //     return context.reportRecoverableError('Could not find an overload for operator ' + expression.operator + `(${JSON.stringify(context.getType(expression.left))}, ${JSON.stringify(context.getType(expression.right))})`)
                    // context.setType(expression, operator.returnType)
                }
                else
                {
                    // (context.executedPhases.inferType! as TypeInferenceContext<'inferType'>).findOverload()
                }
                return context;
            }) {

    static readonly operators: ({ operator: string } & LLVMIRFunctionType)[] = []

}
