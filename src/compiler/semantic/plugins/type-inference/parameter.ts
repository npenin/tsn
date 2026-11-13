import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';

import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { Type } from './_types.js';
import { resolvePendingDeclaration } from './_pending.js';

export class TypeInferenceParameterExpressionWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & ParameterExpression<any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (expression: LocatedASTNode): expression is Located & ParameterExpression<any>
        {
            return 'type' in expression && expression.type === ExpressionType.ParameterExpression;
        },

        function (
            expression: Located & ParameterExpression<any>,
            context: TypeInferenceContext<any>,
            walker,
        )
        {
            // a module-level variable declared further down: infer it now
            if (!context.lookupVariable(expression.name))
                resolvePendingDeclaration(context as never, expression.name, declaration => walker.inferType(declaration as LocatedASTNode, context, walker));
            const variable = context.lookupVariable(expression.name);
            const inferredType = variable?.type
                ?? context.getType(expression);
            if (!inferredType)
                context.reportRecoverableError('Could not infer type', expression.loc)
            else
                context.setType(expression, inferredType);
            return context;
        })
{

}
