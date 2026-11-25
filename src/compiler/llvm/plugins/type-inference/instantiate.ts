import { classStructName } from '../../../semantic/plugins/type-inference/_inheritance.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';

import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import { i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { InstantiateExpression } from '../../../../parser/expressions/instantiate-expression.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { BuiltInTypes, type Type } from '../../../semantic/plugins/type-inference/_types.js';
import { getInferredLLVMType, getSemanticType, registerSemanticIndexType } from './inferred-type.js';

export class LLVMTypeInferenceInstantiateExpressionWalkerPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & InstantiateExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & InstantiateExpression
        {
            return 'type' in expression && expression.type === ExpressionType.Instantiate;
        },

        function (
            expression: Located & InstantiateExpression,
            context: LLVMTypeInferenceContext,
            walker: LLVMTypeInferenceAnalyzer
        )
        {
            augmentResults(context, walker.llvmInferType(expression.callExpression as ExpressionLite as Located & ExpressionLite, context, walker));

            const method = expression.callExpression.method;
            if ('type' in method && method.type === ExpressionType.ConstantExpression)
            {
                const className = String((method as { value?: unknown }).value);
                const semanticType = getSemanticType(context, expression.callExpression);
                registerSemanticIndexType(context, semanticType?.kind === 'typeRef'
                    ? semanticType
                    : BuiltInTypes[className as keyof typeof BuiltInTypes] as Type<LLVMIRType> | undefined);
                const classType: LLVMIRType = {
                    kind: 'ptr',
                    to: {
                        kind: 'struct',
                        name: classStructName(className),
                        fields: new Map<string, LLVMIRType>()
                    }
                };
                context.setType(expression, { kind: 'native', native: classType });
                return context;
            }

            const inferredType = getInferredLLVMType(context, expression)
                ?? getInferredLLVMType(context, expression.callExpression);
            if (!inferredType)
                return context.reportRecoverableError('Could not infer type for instantiation', expression.loc);
            context.setType(expression, inferredType);
            return context;
        })
{

}
