import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { TernaryExpression } from '../../../../parser/expressions/ternary-expression.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';

export class TypeInferenceTernaryExpressionWalkerPlugin

    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & TernaryExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & TernaryExpression
        {
            return 'type' in expression && expression.type === ExpressionType.TernaryExpression;
        },

        function (
            expression: Located & TernaryExpression,
            context: LLVMTypeInferenceContext,
            walker
        )
        {
            augmentResults(context, walker.llvmInferType(expression.first as ExpressionLite as LocatedASTNode, context, walker));
            augmentResults(context, walker.llvmInferType(expression.second as ExpressionLite as LocatedASTNode, context, walker));
            augmentResults(context, walker.llvmInferType(expression.third as ExpressionLite as LocatedASTNode, context, walker));
            let inferredType: Type<LLVMIRType> | undefined;

            const secondType = context.getType(expression.second);
            const thirdType = context.getType(expression.third);
            if (secondType && thirdType && JSON.stringify(secondType) === JSON.stringify(thirdType))
            {
                inferredType = secondType;
            }
            else
                inferredType = secondType ?? thirdType;

            if (inferredType)
                context.setType(expression, inferredType);
            return context;
        })
{

}
