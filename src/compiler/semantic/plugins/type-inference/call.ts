import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { CallExpression } from '../../../../parser/expressions/call-expression.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { FunctionType, Type, TypeReference } from './_types.js';
import { TypeInferenceMemberExpressionWalkerPlugin } from './member.js';
import type { ConstantExpression } from '../../../../parser/expressions/index.js';
import { formatType, returnTypeOf } from './_type-match.js';
import { insertImplicitCast } from './_implicit-casts.js';
import { NumberRuntimeMarker, numberRuntimeType } from '../../../plugins/ecmascript-base/number-runtime.js';
import { widen } from './_narrowing.js';
import { findClassDeclaration, resolveClassType } from './_inheritance.js';
import { voidType } from './_types.js';
import type { ClassDeclaration } from '../../../../parser/statements/index.js';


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
            if (!expression.source && (expression.method as { name?: unknown }).name === 'super')
                return inferSuperCall(expression, context, walker);

            let previous = expression.source as ExpressionLite as Located & ExpressionLite | undefined;
            if (previous && (previous as ExpressionLite & { value?: unknown }).value !== NumberRuntimeMarker)
            {
                const sourceResult = walker.inferType(expression.source as ExpressionLite as LocatedASTNode, context, walker)
                augmentResults(context, sourceResult);
                if (sourceResult.success)
                    previous = (sourceResult.output ?? previous) as Located & ExpressionLite | undefined;

                // `(n).toString()` on a number -> `NumberRuntime.toString(n)` (runtime written in the language itself)
                const receiverType = context.getType(previous as ExpressionLite);
                let plainType = receiverType ? widen(receiverType) : undefined;
                // `number | undefined` (e.g. `map.get(k).toString()`): the value's own type
                if (plainType?.kind === 'union')
                {
                    const present = plainType.members.filter(t => !(t.kind === 'primitive' && (t.name === 'undefined' || t.name === 'null')));
                    if (present.length === 1)
                        plainType = present[0];
                }
                const isNumber = plainType !== undefined
                    && ((plainType.kind === 'primitive' && plainType.name === 'number')
                        || (plainType.kind === 'literal' && plainType.parent.kind === 'primitive' && plainType.parent.name === 'number'));
                if (isNumber && expression.method.type === ExpressionType.ConstantExpression
                    && (expression.method as ConstantExpression<string>).value === 'toString'
                    && expression.arguments.length === 0)
                {
                    const marker = { type: ExpressionType.ConstantExpression, value: NumberRuntimeMarker, loc: expression.loc } as unknown as Located & ExpressionLite;
                    context.setType(marker, numberRuntimeType as Type<any>);
                    (expression as { arguments: unknown[] }).arguments = [previous];
                    expression.source = marker as any;
                    previous = marker;
                }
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
            let callableParameters: FunctionType<any>['parameters'] | undefined;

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
                {
                    returnType = type.returnType;
                    callableParameters = type.parameters;
                }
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
                const sourceType = context.getType(expression.source);
                if (!sourceType)
                    return context.reportUnrecoverableError(
                        `cannot infer the type of the receiver${'name' in expression.source && typeof expression.source.name === 'string' ? ` '${expression.source.name}'` : ''} (unknown global or unsupported expression)`,
                        expression.loc);
                const sourceName = 'name' in expression.source && typeof expression.source.name === 'string'
                    ? expression.source.name
                    : undefined;
                const className = sourceType.kind === 'class' || sourceType.kind === 'typeRef'
                    ? sourceType.name
                    : undefined;
                const isStaticAccess = (sourceName !== undefined
                    && (sourceName === className || sourceName === `#${className}`))
                    || (expression.source as ExpressionLite & { value?: unknown }).value === NumberRuntimeMarker;
                const member = TypeInferenceMemberExpressionWalkerPlugin.getMember(
                    sourceType,
                    (expression.method as ConstantExpression<string>).value,
                    context,
                    expression.loc,
                    isStaticAccess,
                );
                if (member)
                    context.setType(expression.method, member);

                if (member?.kind === 'function')
                {
                    returnType = member.returnType ?? returnTypeOf(member);
                    callableParameters = member.parameters;
                }
                if (member?.kind === 'class')
                {
                    returnType = context.findOverload!(expression, member.constructors, ...expression.arguments).returnType;
                }
                // A signature declared in another module may name a class by a bare reference
                // (`ECMAScriptString`); resolve it so implicit casts match the real class.
                if (returnType?.kind === 'typeRef' && !returnType.base && !returnType.modulePath && !returnType.typeArgs?.length && returnType.name)
                {
                    for (const compiled of context.modules.values())
                    {
                        const exported = compiled.output?.exports[returnType.name];
                        if (exported?.kind === 'class')
                        {
                            returnType = exported;
                            break;
                        }
                    }
                }
                if (!returnType)
                    //     returnType = returnTypeOf()
                    return context.reportRecoverableError(`Unable to infer return type for call expression ${formatType(member)}`, expression.loc);

                context.setType(expression, returnType);
            }

            if (callableParameters)
            {
                for (let i = 0; i < expression.arguments.length; i++)
                {
                    const argument = expression.arguments[i] as ExpressionLite;
                    expression.arguments[i] = insertImplicitCast(
                        argument,
                        context.getType(argument),
                        callableParameters[i]?.type,
                        context,
                    ) as typeof expression.arguments[number];
                }
            }

            return context;
        })
{
}

/** `super(args)` inside a constructor: a call of the base class constructor on `this` (emit reads `superTarget`). */
function inferSuperCall(expression: Located & CallExpression<any, any>, context: TypeInferenceContext<Type<any>>, walker: TypeInferenceAnalyzer<any>): PipelineRunResult<LocatedASTNode>
{
    const self = resolveClassType(context, context.lookupVariable('this')?.type);
    const base = resolveClassType(context, self?.superClass);
    if (!self || !base)
        return context.reportRecoverableError("'super' call outside of a derived class constructor", expression.loc);

    const baseDecl = findClassDeclaration(context, base.name) as (Located & ClassDeclaration<Type<any>>) | undefined;
    const parameters = baseDecl?.constructor?.parameters ?? [];
    for (let i = 0; i < expression.arguments.length; i++)
    {
        const inferred = walker.inferType(expression.arguments[i] as ASTNode as LocatedASTNode, context, walker);
        augmentResults(context, inferred);
        if (inferred.output)
            expression.arguments[i] = inferred.output as any;
        const argument = expression.arguments[i] as ExpressionLite;
        expression.arguments[i] = insertImplicitCast(argument, context.getType(argument), parameters[i]?.declaredType, context) as typeof expression.arguments[number];
    }
    (expression as { superTarget?: string }).superTarget = base.name;
    context.setType(expression, voidType as Type<any>);
    return context;
}
