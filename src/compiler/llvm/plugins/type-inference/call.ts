import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { CallExpression } from '../../../../parser/expressions/call-expression.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { typeToLLVM, type LLVMIRFunctionType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { FunctionType, Type } from '../../../semantic/plugins/type-inference/_types.js';

export class TypeInferenceCallExpressionWalkerPlugin
    extends extendWalker('llvmInferType', function (expression: LocatedASTNode,
        context: LLVMTypeInferenceContext,
        walker: TypeInferenceAnalyzer): expression is Located & CallExpression<any, any>
    {
        return 'type' in expression && expression.type === ExpressionType.CallExpression;
    },
        function (
            expression: Located & CallExpression<any, any>,
            context: LLVMTypeInferenceContext,
            walker: TypeInferenceAnalyzer
        ): PipelineRunResult<LocatedASTNode>
        {
            let returnType: Type<LLVMIRType> | undefined;
            if (expression.source)
            {
                augmentResults(context, walker.llvmInferType(expression.source as ASTNode as LocatedASTNode, context, walker));
                augmentResults(context, walker.llvmInferType(expression.method as ASTNode as LocatedASTNode, context, walker));
            }
            else
            {
                if (expression.method.type !== 'const')
                    return context.reportRecoverableError('The method is not a constant', expression.loc);

                const f = context.lookupVariable(expression.method.value);
                returnType = f?.type.kind === 'function' ? f.type.returnType : undefined;
                if (f)
                    context.setType(expression.method, f.type);
            }

            for (const arg of expression.arguments)
            {
                augmentResults(context, walker.llvmInferType(arg as ASTNode as LocatedASTNode, context, walker));
            }

            const functionName = walker.getFunctionName(expression.method);

            // if (functionName)
            //     returnType = context.functionReturnTypes.get(functionName);

            if (!returnType)
            {
                const func = (context.executedPhases.inferType! as TypeInferenceContext<LLVMIRType>).getType(expression) as FunctionType<LLVMIRType>;
                if (func)
                {
                    const funcIRType = typeToLLVM(func) as LLVMIRFunctionType;
                    context.setType(expression.method, { kind: 'native', native: funcIRType });
                    returnType = { kind: 'native', native: funcIRType.returnType };
                }
            }

            if (!returnType)
                return context.reportRecoverableError(`Unable to infer return type for call expression ${functionName}`, expression.loc);

            context.setType(expression, returnType!);
            return context;
        })
{
}
