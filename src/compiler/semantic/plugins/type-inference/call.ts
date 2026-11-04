import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { CallExpression } from '../../../../parser/expressions/call-expression.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Type, TypeReference } from './_types.js';
import { TypeInferenceMemberExpressionWalkerPlugin } from './member.js';
import type { ConstantExpression } from '../../../../parser/expressions/index.js';
import { formatType, returnTypeOf } from './_type-match.js';


export class TypeInferenceCallExpressionWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & CallExpression<any, any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (expression: LocatedASTNode,
            context: TypeInferenceContext<any>,
            walker: TypeInferenceAnalyzer<any>): expression is Located & CallExpression<any, any>
        {
            return 'type' in expression && expression.type === ExpressionType.CallExpression;
        },
        function (
            expression: Located & CallExpression<any, any>,
            context: TypeInferenceContext<Type<any>>,
            walker: TypeInferenceAnalyzer<any>
        ): PipelineRunResult<LocatedASTNode>
        {
            let previous = expression.source as ExpressionLite as Located & ExpressionLite | undefined;
            if (previous)
            {
                const sourceResult = walker.inferType(expression.source as ExpressionLite as LocatedASTNode, context, walker)
                augmentResults(context, sourceResult);
                if (sourceResult.success)
                    previous = (sourceResult.output ?? previous) as Located & ExpressionLite | undefined;
            }
            augmentResults(context, walker.inferType(expression.method as ExpressionLite as LocatedASTNode, context, walker, previous));

            for (let i = 0; i < expression.arguments.length; i++)
            {
                const newArg = walker.inferType(expression.arguments[i] as ASTNode as LocatedASTNode, context, walker);
                augmentResults(context, newArg);
                if (newArg.output)
                    expression.arguments[i] = newArg.output as any;
            }

            let returnType: Type<any> | undefined;

            if (!expression.source)
            {
                const functionName = walker.getFunctionName(expression.method);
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
                    returnType = context.findOverload!(expression, type.constructors, ...expression.arguments).returnType;
                }
                // if (type?.kind === 'native' && type.constructors)
                // {
                //     context.findOverload!(expression, type.constructors, ...expression.arguments);
                //     returnType = type;
                // }
                if (!returnType)
                    return context.reportRecoverableError(`Unable to infer return type for call expression ${functionName}`, expression.loc);
                context.setType(expression, returnType!);
            }
            else
            {
                const member = TypeInferenceMemberExpressionWalkerPlugin.getMember(context.getType(expression.source)!, (expression.method as ConstantExpression<string>).value, context, expression.loc);
                if (member)
                    context.setType(expression.method, member);

                if (member?.kind === 'function')
                    returnType = member.returnType ?? returnTypeOf(member);
                if (member?.kind === 'class')
                {
                    returnType = context.findOverload!(expression, member.constructors, ...expression.arguments).returnType;
                }
                if (!returnType)
                    //     returnType = returnTypeOf()
                    return context.reportRecoverableError(`Unable to infer return type for call expression ${formatType(member)}`, expression.loc);

                context.setType(expression, returnType);
            }

            return context;
        })
{
}