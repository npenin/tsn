import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { UnaryExpression } from '../../../../parser/expressions/unary-expression.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import { i1Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import { getInferredLLVMType } from './inferred-type.js';

export class LLVMTypeInferenceUnaryExpressionWalkerPlugin

    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & UnaryExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & UnaryExpression
        {
            return 'type' in expression && expression.type === ExpressionType.UnaryExpression;
        },

        function (
            expression: Located & UnaryExpression,
            context: LLVMTypeInferenceContext,
            walker: LLVMTypeInferenceAnalyzer
        )
        {
            augmentResults(context, walker.llvmInferType(expression.operand as LocatedASTNode, context, walker));

            if (expression.operator === '!')
            {
                context.setType(expression, getInferredLLVMType(context, expression) ?? { kind: 'native', native: i1Type });
            }
            else //if (expression.operator === '-' || expression.operator === '+')
            {
                const inferredType = getInferredLLVMType(context, expression)
                    ?? getInferredLLVMType(context, expression.operand);
                if (!inferredType)
                    return context.reportRecoverableError(`Could not infer type for unary expression '${expression.operator}'`, expression.loc);
                context.setType(expression, inferredType);
            }

            return context;
        }
    )
{

}
