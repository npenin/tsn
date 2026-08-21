import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { NewExpression } from '../../../../parser/expressions/new-expression.js';

import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';

export class TypeInferenceNewExpressionWalkerPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & NewExpression<any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & NewExpression<any>
        {
            return 'type' in expression && expression.type === ExpressionType.NewExpression;
        },

        function (
            expression: Located & NewExpression<any>,
            context: LLVMTypeInferenceContext,
            walker
        )
        {
            if ('init' in expression)
            {
                for (const initExpr of expression.init)
                {
                    augmentResults(context, walker.llvmInferType(initExpr as ExpressionLite as LocatedASTNode, context, walker));
                }
            }

            const inferredType = context.getType(expression)
                ?? { kind: 'native', native: i32Type };
            context.setType(expression, inferredType);
            return context;
        }
    )
{ }
