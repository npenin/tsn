import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { MemberExpression } from '../../../../parser/expressions/member-expression.js';

import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';

export class TypeInferenceMemberExpressionWalkerPlugin

    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & MemberExpression<any, any, any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer>('llvmInferType',
        function (expression: ExpressionLite | Statement): expression is Located & MemberExpression<any, any, any>
        {
            return 'type' in expression && expression.type === ExpressionType.MemberExpression;
        },
        function (
            expression: MemberExpression<any, any, any>,
            context: LLVMTypeInferenceContext,
            walker
        )
        {
            if (expression.source)
                augmentResults(context, walker.llvmInferType(expression.source as ExpressionLite as LocatedASTNode, context, walker));
            augmentResults(context, walker.llvmInferType(expression.member as ExpressionLite as LocatedASTNode, context, walker));

            const inferredType = context.getType(expression)
                ?? { kind: 'native', native: i32Type };
            context.setType(expression, inferredType);
            return context;
        })
{

}

