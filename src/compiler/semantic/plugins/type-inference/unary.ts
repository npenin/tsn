import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { UnaryExpression } from '../../../../parser/expressions/unary-expression.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Operator } from './_types.js';
import { wrapNarrow } from './_narrowing.js';
import { narrowKeyOf } from '../../../plugins/serialize/index.js';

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
            augmentResults(context, walker.inferType(expression.operand as LocatedASTNode, context, walker));

            if (!context.success)
                return context;

            const operandType = context.getType(expression.operand);

            const operator = context.findOverload!(expression, expression.overloads ?? context.operators.getAllForSymbol(expression.operator), expression.operand) as Operator<any>

            if (!operator)
                return context.reportRecoverableError(`No operator could be found for ${expression.operator} ${JSON.stringify(operandType)}`, expression.loc)

            if (operator.replace)
            {
                const newExp = operator.replace(context, expression);

                if (newExp !== expression && !context.getType(newExp))
                    context.setType(newExp, operator.returnType ?? operator);

                return context.pass(newExp);
            }

            // narrow() gets the RAW operand type (possibly a NarrowType), not
            // widened — unlike the binary walker, which widens before calling
            // narrow. That's deliberate: `!` needs to SEE the operand's own
            // facts (via factsOf) to invert them, whereas an infix comparison
            // like === expects a plain value type to compare against.
            const narrowed = operator.narrow
                ? operator.narrow(operandType!, undefined, narrowKeyOf(expression.operand), undefined)
                : undefined;

            context.setType(expression, narrowed ?? (operator.returnType ?? operator));

            return context;
        }
    )
{
    static readonly operators: Operator<any>[] = []

}