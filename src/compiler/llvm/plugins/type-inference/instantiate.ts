import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';

import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { InstantiateExpression } from '../../../../parser/expressions/instantiate-expression.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';

export class TypeInferenceInstantiateExpressionWalkerPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & InstantiateExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & InstantiateExpression
        {
            return 'type' in expression && expression.type === ExpressionType.Instantiate;
        },

        function (
            expression: Located & InstantiateExpression,
            context: LLVMTypeInferenceContext,
            walker
        )
        {
            augmentResults(context, walker.llvmInferType(expression.callExpression as ExpressionLite as Located & ExpressionLite, context, walker));

            const method = expression.callExpression.method;
            if ('type' in method && method.type === ExpressionType.ConstantExpression)
            {
                const className = String(method.value);
                const classType: LLVMIRType = {
                    kind: 'ptr',
                    to: {
                        kind: 'struct',
                        name: `class.${className}`,
                        fields: []
                    }
                };
                context.setType(expression, { kind: 'native', native: classType });
                return context;
            }

            const inferredType = context.getType(expression.callExpression)
                ?? { kind: 'native', native: i32Type };
            context.setType(expression, inferredType);
            return context;
        })
{

}
