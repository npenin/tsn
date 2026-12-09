import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { f64Type, i1Type, i32Type, i64Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { TypeInferenceContext, TypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { bigIntType, booleanType, numberType, regexType, stringType, undefinedType, type Type } from './_types.js';

export class TypeInferenceConstantExpressionWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & ConstantExpression<any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType', function (expression: LocatedASTNode): expression is Located & ConstantExpression<any>
    {
        return 'type' in expression && expression.type === ExpressionType.ConstantExpression;
    },
        function (
            expression: Located & ConstantExpression<any>,
            context: TypeInferenceContext<any>,
            walker: TypeInferenceAnalyzer<any>,
            previous
        )
        {
            let inferredType: Type<any> | undefined;
            switch (typeof expression.value)
            {
                case 'number':
                    inferredType = { kind: 'literal', parent: numberType, value: expression.value };
                    break;
                case 'boolean':
                    inferredType = { kind: 'literal', parent: booleanType, value: expression.value };
                    break;
                case 'string':
                    inferredType = { kind: 'literal', parent: stringType, value: expression.value };
                    break;
                case 'bigint':
                    inferredType = bigIntType;
                    break;
                case 'undefined':
                    inferredType = undefinedType;
                    break;
                case 'object':
                    if (expression.value === null)
                        inferredType = undefinedType;
                    // the only other object a constant holds is a regular expression literal
                    else
                        inferredType = { kind: 'literal', parent: regexType, value: expression.value };
            }
            if (!inferredType)
                return context.reportRecoverableError(`Unable to infer type for constant expression: ${String(expression.value)} (${typeof expression.value})`);

            context.setType(expression, inferredType);
            return context;
        })
{
}
