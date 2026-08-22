import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { UnaryExpression } from '../../../../parser/expressions/unary-expression.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i1Type, i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { FunctionType, Operator, Type } from './_types.js';
import { applyFacts, invertFacts, type NarrowingFact } from './_narrowing.js';

export class TypeInferenceUnaryExpressionWalkerPlugin

    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & UnaryExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (expression: LocatedASTNode): expression is Located & UnaryExpression
        {
            return 'type' in expression && expression.type === ExpressionType.UnaryExpression;
        },

        function (
            expression: Located & UnaryExpression & { overloads?: Operator<any>[] },
            context: TypeInferenceContext<any>,
            walker
        )
        {
            const operandResult = walker.inferType(expression.operand as LocatedASTNode, context, walker);
            augmentResults(context, operandResult);

            if (!context.success)
                return context;

            const operator = context.findOverload!(expression, expression.overloads ?? context.operators.getAllForSymbol(expression.operator), expression.operand) as Operator<any>

            if (!operator)
                return context.reportRecoverableError(`No operator could be found for ${expression.operator} ${JSON.stringify(context.getType(expression.operand))}`, expression.loc)

            // Handle narrowing for unary operators (primarily `!`)
            const operandFacts = context.takeUpcomingFact();
            
            if (operandFacts.length > 0 && expression.operator === '!')
            {
                // For `!`: invert all facts from the operand
                const invertedFacts = invertFacts(operandFacts);
                for (const fact of invertedFacts)
                    context.addUpcomingFact(fact);
            }
            else
            {
                // For other unary operators, bubble up facts unchanged
                for (const fact of operandFacts)
                    context.addUpcomingFact(fact);
            }

            if (operator.replace)
            {
                const newExp = operator.replace(context, expression);

                if (newExp !== expression)
                    context.setType(newExp, operator.returnType ?? operator);

                return context.pass(newExp);
            }

            context.setType(expression, operator.returnType ?? operator);

            return context;
        }
    )
{
    static readonly operators: Operator<any>[] = []

}
