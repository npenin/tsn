import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { LambdaExpression } from '../../../../parser/expressions/lambda-expression.js';

import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { getInferredLLVMType } from './inferred-type.js';

export class LLVMTypeInferenceLambdaExpressionWalkerPlugin

    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & LambdaExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & LambdaExpression
        {
            return 'type' in expression && expression.type === ExpressionType.LambdaExpression;
        },

        function (
            expression: Located & LambdaExpression,
            context: LLVMTypeInferenceContext,
            walker: LLVMTypeInferenceAnalyzer
        )
        {
            if ('body' in expression)
            {
                augmentResults(context, walker.llvmInferType(expression.body as ExpressionLite as LocatedASTNode, context, walker));
            }

            const inferredType = getInferredLLVMType(context, expression);
            if (!inferredType)
                return context.reportRecoverableError('Could not infer type for lambda expression', expression.loc);
            context.setType(expression, inferredType);
            return context;
        }
    )
{

}
