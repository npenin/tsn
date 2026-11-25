import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { AssignmentExpression } from '../../../../parser/expressions/assignment-expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { isLLVMType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { getInferredLLVMType } from './inferred-type.js';

export class LLVMTypeInferenceAssignmentExpressionWalkerPlugin
    extends extendWalker('llvmInferType', (expression: LocatedASTNode): expression is Located & AssignmentExpression =>
    {
        return 'type' in expression && expression.type === ExpressionType.AssignmentExpression;
    },
        function (
            expression: Located & AssignmentExpression,
            context: LLVMTypeInferenceContext,
            walker: LLVMTypeInferenceAnalyzer
        ): PipelineRunResult<LocatedASTNode>
        {
            augmentResults(context, walker.llvmInferType(expression.left as ExpressionLite as LocatedASTNode, context, walker));
            augmentResults(context, walker.llvmInferType(expression.right as ExpressionLite as LocatedASTNode, context, walker));

            const inferredType = getInferredLLVMType(context, expression)
                ?? getInferredLLVMType(context, expression.right)
                ?? getInferredLLVMType(context, expression.left);

            if (inferredType)
                context.setType(expression, inferredType);

            return context;
        })
{ }
