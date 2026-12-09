import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { NewExpression } from '../../../../parser/expressions/new-expression.js';

import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { getInferredLLVMType } from './inferred-type.js';

export class LLVMTypeInferenceNewExpressionWalkerPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & NewExpression<any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & NewExpression<any>
        {
            return 'type' in expression && expression.type === ExpressionType.NewExpression;
        },

        function (
            expression: Located & NewExpression<any>,
            context: LLVMTypeInferenceContext,
            walker: LLVMTypeInferenceAnalyzer
        )
        {
            if ('init' in expression)
            {
                for (const initExpr of expression.init)
                {
                    // `{ [expr]: v }`: a computed key is an expression of its own
                    const key = initExpr.member as unknown as { name?: unknown; value?: unknown; type?: unknown } | undefined;
                    if (key && typeof key === 'object' && key.type !== undefined && typeof key.name !== 'string' && typeof key.value !== 'string')
                        augmentResults(context, walker.llvmInferType(key as unknown as LocatedASTNode, context, walker));
                    augmentResults(context, walker.llvmInferType(initExpr.source as ExpressionLite as LocatedASTNode, context, walker));
                }
            }

            const inferredType = getInferredLLVMType(context, expression);
            if (!inferredType)
                return context.reportRecoverableError('Could not infer type for object construction', expression.loc);
            context.setType(expression, inferredType);
            return context;
        }
    )
{ }
