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
import { applyFacts, type NarrowingFact } from './_narrowing.js';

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
            // Infer the condition (first operand)
            const conditionResult = walker.inferType(expression.first as unknown as LocatedASTNode, context, walker);
            augmentResults(context, conditionResult);

            // Collect facts from the condition
            const conditionFacts = context.takeUpcomingFact();

            // For ternary: condition ? second : third
            // - Apply whenTrue facts to second branch
            // - Apply whenFalse facts to third branch
            if (conditionFacts.length > 0)
            {
                applyFacts(context, expression.second as unknown as LocatedASTNode, conditionFacts, 'whenTrue');
            }
            
            const secondResult = walker.inferType(expression.second as unknown as LocatedASTNode, context, walker);
            augmentResults(context, secondResult);
            
            if (conditionFacts.length > 0)
                context.exitScope(expression.second as unknown as LocatedASTNode);

            if (conditionFacts.length > 0)
            {
                applyFacts(context, expression.third as unknown as LocatedASTNode, conditionFacts, 'whenFalse');
            }
            
            const thirdResult = walker.inferType(expression.third as unknown as LocatedASTNode, context, walker);
            augmentResults(context, thirdResult);
            
            if (conditionFacts.length > 0)
                context.exitScope(expression.third as unknown as LocatedASTNode);

            // Re-collect any facts that were pushed during second/third evaluation
            // and re-push them as this expression's own facts
            const ownFacts = context.takeUpcomingFact();
            for (const fact of ownFacts)
                context.addUpcomingFact(fact);

            // Determine the type of the ternary expression
            let inferredType: Type<any> | undefined;

            const secondType = context.getType(expression.second as unknown as ExpressionLite);
            const thirdType = context.getType(expression.third as unknown as ExpressionLite);
            
            // If both branches have the same type, use that type
            // Otherwise use the union of both types
            if (secondType && thirdType)
            {
                // Simple check for same type
                if (JSON.stringify(secondType) === JSON.stringify(thirdType))
                {
                    inferredType = secondType;
                }
                else
                {
                    // Create a union type
                    inferredType = {
                        kind: 'union',
                        members: [secondType, thirdType]
                    };
                }
            }
            else
            {
                inferredType = secondType ?? thirdType;
            }

            if (inferredType)
                context.setType(expression, inferredType);
            
            return context;
        }
    )
{

}
