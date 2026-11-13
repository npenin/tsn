import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';

import type { TypeInferenceContext, TypeInferenceAnalyzer } from '../type-inference.js';
import type { InstantiateExpression } from '../../../../parser/expressions/instantiate-expression.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import { unknownType, type ClassType, type Type, type TypeReference } from './_types.js';
import { TypeInferenceMemberExpressionWalkerPlugin } from './member.js';
import type { ConstantExpression } from '../../../../parser/expressions/index.js';

export class TypeInferenceInstantiateExpressionWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & InstantiateExpression, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (expression: LocatedASTNode): expression is Located & InstantiateExpression
        {
            return 'type' in expression && expression.type === ExpressionType.Instantiate;
        },

        function (
            expression: Located & InstantiateExpression,
            context: TypeInferenceContext<any>,
            walker
        )
        {
            // augmentResults(context, walker.inferType(expression.callExpression as ExpressionLite as Located & ExpressionLite, context, walker));


            let previous = expression.callExpression.source as ExpressionLite as Located & ExpressionLite | undefined;
            if (previous)
            {
                const sourceResult = walker.inferType(expression.callExpression.source as ExpressionLite as LocatedASTNode, context, walker)
                augmentResults(context, sourceResult);
                if (sourceResult.success)
                    previous = (sourceResult.output ?? previous) as Located & ExpressionLite | undefined;
            }
            augmentResults(context, walker.inferType(expression.callExpression.method as ExpressionLite as LocatedASTNode, context, walker, previous));

            for (let i = 0; i < expression.callExpression.arguments.length; i++)
            {
                const newArg = walker.inferType(expression.callExpression.arguments[i] as ASTNode as LocatedASTNode, context, walker);
                augmentResults(context, newArg);
                if (newArg.output)
                    expression.callExpression.arguments[i] = newArg.output as any;
            }

            let returnType: Type<any> | undefined;

            if (!expression.callExpression.source)
            {
                const functionName = walker.getFunctionName(expression.callExpression.method);
                if (!functionName)
                    return context.reportUnrecoverableError('cannot find function ', expression.loc);
                const f = context.lookupVariable(functionName);
                let type = f?.type;
                if (type?.kind === 'typeRef')
                {
                    if (type.modulePath)
                    {
                        type = context.modules.get(type.modulePath!)?.output?.exports[type.name!];
                        if (type)
                        {
                            if ((f?.type as TypeReference<any>).typeArgs?.length)
                                f!.type = context.resolveGeneric!(type, ...(f?.type as TypeReference<any>).typeArgs!);
                            else
                                f!.type = type;

                        }
                    }
                    if (type?.kind === 'typeRef' && type.typeArgs?.length)
                    {
                        type = context.resolveGeneric!(type);
                    }
                }
                if (type?.kind === 'function')
                    returnType = type.returnType;
                if (type?.kind === 'class')
                {
                    // `new Map<string, X>()`: bind the class's type parameters to the explicit type arguments
                    const typeArgs = expression.callExpression.typeArgs as Type<any>[] | undefined;
                    returnType = typeArgs?.length && type.typeParams?.length
                        ? { kind: 'typeRef', name: type.name, base: type, typeArgs } as Type<any>
                        : type;
                }
                // if (type?.kind === 'native' && type.constructors)
                // {
                //     context.findOverload!(expression.callExpression, type.constructors, ...expression.callExpression.arguments);
                //     returnType = type;
                // }
                if (!returnType)
                    return context.reportRecoverableError(`Unable to infer return type for call expression ${functionName}`, expression.loc);
                context.setType(expression, returnType!);
            }
            else
            {
                const member = TypeInferenceMemberExpressionWalkerPlugin.getMember(context.getType(expression.callExpression)!, (expression.callExpression.method as ConstantExpression<string>).value, context, expression.loc);
                if (member)
                    context.setType(expression, member);
                else
                    context.reportRecoverableError('unable to determine type of new ' + expression.callExpression);
            }

            // context.setType(expression, (context.getType(expression.callExpression) as ClassType<any>).instanceType);
            return context;

            // const inferredType = context.getType(expression.callExpression)
            //     ?? unknownType;
            // context.setType(expression, inferredType);
            // return context;
        })
{

}
