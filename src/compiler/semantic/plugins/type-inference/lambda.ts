import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { LambdaExpression } from '../../../../parser/expressions/lambda-expression.js';

import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Type } from './_types.js';

export class TypeInferenceLambdaExpressionWalkerPlugin

    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & LambdaExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (expression: LocatedASTNode): expression is Located & LambdaExpression
        {
            return 'type' in expression && expression.type === ExpressionType.LambdaExpression;
        },

        function (
            expression: Located & LambdaExpression,
            context: TypeInferenceContext<any>,
            walker: TypeInferenceAnalyzer<any>
        )
        {
            if ('body' in expression)
            {
                augmentResults(context, walker.inferType(expression.body as ExpressionLite as LocatedASTNode, context, walker));
            }

            const inferredType = context.getType(expression);

            context.setType(expression, inferredType!);
            return context;
        }
    )
{

}
