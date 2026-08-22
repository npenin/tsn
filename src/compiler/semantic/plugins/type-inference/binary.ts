import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { BinaryExpression } from '../../../../parser/expressions/binary-expression.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i1Type, isLLVMType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { FunctionType, Operator, Type } from './_types.js';
import type { TypeExpression } from '../../../../parser/types.js';
import { narrowKeyOf, isNarrowableExpression } from '../../../plugins/serialize/index.js';
import { applyFacts, type NarrowingFact } from './_narrowing.js';
// import { MandatoryType } from '../../../plugins/ecmascript/mandatory-chaining.js';

export class TypeInferenceBinaryExpressionWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & BinaryExpression<Located & ExpressionLite>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>
        ('inferType',
            function (expression: LocatedASTNode): expression is Located & BinaryExpression<Located & ExpressionLite>
            {
                return 'type' in expression && expression.type === ExpressionType.BinaryExpression;
            },
            function (
                this: TypeInferenceBinaryExpressionWalkerPlugin,
                expression: Partial<Located> & (BinaryExpression<Partial<Located> & ExpressionLite>) & { overloads?: Operator<any>[] },
                context: TypeInferenceContext<any>,
                walker: TypeInferenceAnalyzer<any>
            ): PipelineRunResult<LocatedASTNode> 
            {
                let left = walker.inferType(expression.left, context, walker);
                augmentResults(context, left);
                if (left.success && left.output)
                    expression.left = left.output as Located & ExpressionLite;

                const leftFacts = context.takeUpcomingFact();

                const candidateOperators = expression.overloads ?? context.operators.getAllForSymbol(expression.operator);
                const shortCircuit = candidateOperators.find(
                    (op): op is Operator<any> & { type: 'infix'; shortCircuit: 'whenTrue' | 'whenFalse' } =>
                        op.type === 'infix' && !!op.shortCircuit
                )?.shortCircuit;

                let rightFacts: ReturnType<typeof context.takeUpcomingFact> = [];

                if (expression.overloads?.every(op => op.type === 'infix' && !op.commutative && op.params[1]?.parsingMode === 'type'))
                    context.setType(expression.right, expression.right as unknown as Type<any>);
                else
                {
                    if (shortCircuit && leftFacts.length)
                        applyFacts(context, expression.right, leftFacts, shortCircuit);

                    let right = walker.inferType(expression.right, context, walker);
                    augmentResults(context, right);
                    if (right.success && right.output)
                        expression.right = right.output as Partial<Located> & ExpressionLite;

                    rightFacts = context.takeUpcomingFact();

                    if (shortCircuit && leftFacts.length)
                        context.exitScope(expression.right);
                }

                if (!context.success)
                    return context;

                const operators = expression.overloads ?? context.operators.getAllForSymbol(expression.operator);
                if (!operators.length)
                    return context.reportRecoverableError(`The operator ${expression.operator} is not defined`);

                let inferredType = context.findOverload!(expression, operators, expression.left, expression.right) as Operator<any>;

                inferredType = context.resolveGeneric!(inferredType, expression.left, expression.right);

                if (inferredType?.returnType)
                    context.setType(expression, inferredType.returnType);

                let ownFact: NarrowingFact<Type<any>> | undefined;
                if (inferredType.narrow)
                {
                    // Only narrow if both operands are narrowable (bare identifiers/constants)
                    // Member chains are excluded per option (b) in design doc
                    const leftKey = isNarrowableExpression(expression.left) ? narrowKeyOf(expression.left) : undefined;
                    const rightKey = isNarrowableExpression(expression.right) ? narrowKeyOf(expression.right) : undefined;
                    ownFact = inferredType.narrow(context.getType(expression.left)!, context.getType(expression.right)!, leftKey, rightKey);
                }

                for (const fact of [...leftFacts, ...rightFacts, ...(ownFact ? [ownFact] : [])])
                    context.addUpcomingFact(fact);

                if (inferredType.replace)
                {
                    const newExp = inferredType.replace(context, expression.left, expression.right) as LocatedASTNode;
                    if (!context.getType(newExp))
                        context.setType(newExp, inferredType.returnType ?? inferredType);
                    return context.pass(newExp);
                }
                else
                    context.setType(expression, inferredType.returnType);

                return context;
            })
{

    // static isComparisonOperator(operator: string): boolean
    // {
    //     return ['==', '!=', '<', '<=', '>', '>=', 'instanceof'].includes(operator);
    // }

    // static isLogicalOperator(operator: string): boolean
    // {
    //     return ['&&', '||'].includes(operator);
    // }

    static readonly operators: Operator<any>[] = []
}
