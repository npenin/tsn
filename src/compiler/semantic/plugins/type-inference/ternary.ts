import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { TernaryExpression } from '../../../../parser/expressions/ternary-expression.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Type } from './_types.js';
import { applyFacts } from './_narrowing.js';

export class TypeInferenceTernaryExpressionWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & TernaryExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (expression: LocatedASTNode): expression is Located & TernaryExpression
        {
            return 'type' in expression && expression.type === ExpressionType.TernaryExpression;
        },

        function (
            expression: Located & TernaryExpression,
            context: TypeInferenceContext<any>,
            walker
        )
        {
            augmentResults(context, walker.inferType(expression.first as ExpressionLite as LocatedASTNode, context, walker));

            const facts = context.takeUpcomingFact();

            if (facts.length)
                applyFacts(context, expression.second as LocatedASTNode, facts, 'whenTrue');
            augmentResults(context, walker.inferType(expression.second as ExpressionLite as LocatedASTNode, context, walker));
            if (facts.length)
                context.exitScope(expression.second as LocatedASTNode);

            if (facts.length)
                applyFacts(context, expression.third as LocatedASTNode, facts, 'whenFalse');
            augmentResults(context, walker.inferType(expression.third as ExpressionLite as LocatedASTNode, context, walker));
            if (facts.length)
                context.exitScope(expression.third as LocatedASTNode);

            let inferredType: Type<any> | undefined;

            const secondType = context.getType(expression.second);
            const thirdType = context.getType(expression.third);
            // if (secondType && thirdType && JSON.stringify(secondType) === JSON.stringify(thirdType))
            // {
            //     inferredType = secondType;
            // }
            // else
            inferredType = secondType ?? thirdType;

            if (inferredType)
                context.setType(expression, inferredType);
            return context;
        })
{

}
