import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { TernaryExpression } from '../../../../parser/expressions/ternary-expression.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { getInferredLLVMType } from './inferred-type.js';

export class LLVMTypeInferenceTernaryExpressionWalkerPlugin

    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & TernaryExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & TernaryExpression
        {
            return 'type' in expression && expression.type === ExpressionType.TernaryExpression;
        },

        function (
            expression: Located & TernaryExpression,
            context: LLVMTypeInferenceContext,
            walker: LLVMTypeInferenceAnalyzer
        )
        {
            augmentResults(context, walker.llvmInferType(expression.first as ExpressionLite as LocatedASTNode, context, walker));
            augmentResults(context, walker.llvmInferType(expression.second as ExpressionLite as LocatedASTNode, context, walker));
            augmentResults(context, walker.llvmInferType(expression.third as ExpressionLite as LocatedASTNode, context, walker));
            const inferredType = getInferredLLVMType(context, expression)
                ?? getInferredLLVMType(context, expression.second)
                ?? getInferredLLVMType(context, expression.third);

            if (inferredType)
                context.setType(expression, inferredType);
            return context;
        })
{

}
