import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { f64Type, i1Type, i32Type, i64Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../index.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { getInferredLLVMType } from './inferred-type.js';

export class LLVMTypeInferenceConstantExpressionWalkerPlugin
    extends extendWalker('llvmInferType', function (expression: LocatedASTNode): expression is Located & ConstantExpression<any>
    {
        return 'type' in expression && expression.type === ExpressionType.ConstantExpression;
    },
        function (
            expression: Located & ConstantExpression<any>,
            context: LLVMTypeInferenceContext,
            walker: LLVMTypeInferenceAnalyzer
        )
        {
            if (typeof expression.value !== 'string')
            {
                const semanticType = getInferredLLVMType(context, expression);
                if (semanticType)
                {
                    context.setType(expression, semanticType);
                    return context;
                }
            }

            let inferredType: LLVMIRType | undefined;
            switch (typeof expression.value)
            {
                case 'number':
                    inferredType = Number.isInteger(expression.value) ? i32Type : f64Type;
                    break;
                case 'boolean':
                    inferredType = i1Type;
                    break;
                case 'string':
                    inferredType = (expression as ConstantExpression<string> & { llvmCString?: boolean }).llvmCString
                        ? { kind: 'cstring' }
                        : i64Type;
                    break;
            }
            if (!inferredType)
                return context.reportRecoverableError(`Unable to infer type for constant expression: ${typeof expression.value === 'function' ? `[class ${expression.value.name}]` : String(expression.value)} (${typeof expression.value})`, expression.loc);

            context.setType(expression, { kind: 'native', native: inferredType });
            return context;
        })
{
}
