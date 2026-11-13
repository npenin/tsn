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
import { formatType, returnTypeOf, specializeFunction, substituteTypeParams } from './_type-match.js';
import { insertImplicitCast } from './_implicit-casts.js';
import { NumberRuntimeMarker, numberRuntimeType } from '../../../plugins/ecmascript-base/number-runtime.js';
import { widen } from './_narrowing.js';
import { findClassDeclaration, resolveClassType } from './_inheritance.js';
import { unknownType, voidType } from './_types.js';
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
            // `super.method(...)`: the receiver is `this`, typed as the base class; dispatch is static
            const isSuperReceiver = !!previous && (previous as { name?: unknown }).name === 'super' && (previous as { type?: string }).type === ExpressionType.ParameterExpression;
            if (isSuperReceiver)
            {
                const self = resolveClassType(context, context.lookupVariable('this')?.type);
                const base = resolveClassType(context, self?.superClass);
                if (!base)
                    return context.reportRecoverableError("'super' used outside of a derived class", expression.loc);
                context.setType(previous!, base as Type<any>);
                (expression as { superTarget?: string }).superTarget = base.name;
            }
            if (previous && !isSuperReceiver && (previous as ExpressionLite & { value?: unknown }).value !== NumberRuntimeMarker)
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

            // A lambda whose parameters carry no annotation takes them from the callee's callback parameter
            // (`xs.map(x => x * 2)`); it is inferred after the other arguments, which may bind type parameters.
            const needsContext = (argument: unknown): boolean =>
            {
                const candidate = argument as { type?: string; name?: unknown; parameters?: { declaredType?: unknown }[] };
                return candidate.type === 'function-declaration' && typeof candidate.name === 'string' && candidate.name.startsWith('anonymous<')
                    && !!candidate.parameters?.some(parameter => !parameter.declaredType);
            };
            const contextual = expression.arguments.map((argument, index) => needsContext(argument) ? index : -1).filter(index => index >= 0);
            for (let i = 0; i < expression.arguments.length; i++)
            {
                if (contextual.includes(i))
                    continue;
                const newArg = walker.inferType(expression.arguments[i] as ASTNode as LocatedASTNode, context, walker);
                augmentResults(context, newArg);
                if (newArg.output)
                    expression.arguments[i] = newArg.output as any;
            }
            if (contextual.length)
            {
                const callee = calleeSignature(expression, context, previous);
                const names = new Set((callee?.typeParams ?? []).map(param => param.name));
                const bindings = new Map<string, Type<any>>();
                callee?.parameters.forEach((parameter, i) =>
                {
                    const argument = expression.arguments[i] as ExpressionLite | undefined;
                    const argumentType = argument && !contextual.includes(i) ? context.getType(argument) : undefined;
                    if (argumentType)
                        bindTypeParams(parameter.type, argumentType, names, bindings);
                });
                for (const i of contextual)
                {
                    const callback = callee?.parameters[i]?.type;
                    const lambda = expression.arguments[i] as unknown as { parameters: { declaredType?: Type<any> }[] };
                    if (callback?.kind === 'function')
                        lambda.parameters.forEach((parameter, j) =>
                        {
                            const expected = callback.parameters[j]?.type;
                            if (!parameter.declaredType && expected)
                                parameter.declaredType = bindings.size ? substituteTypeParams(expected, bindings) : expected;
                        });
                    const newArg = walker.inferType(expression.arguments[i] as ASTNode as LocatedASTNode, context, walker);
                    augmentResults(context, newArg);
                    if (newArg.output)
                        expression.arguments[i] = newArg.output as any;
                }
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
                    type = specializeGenericCall(type, expression, context);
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
                    const callee = specializeGenericCall(member, expression, context);
                    returnType = callee.returnType ?? returnTypeOf(callee);
                    callableParameters = callee.parameters;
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


/** `T` in `x: T` / `xs: Array<T>` bound from the argument types (first binding of a name wins) */
function bindTypeParams(parameter: Type<any>, argument: Type<any>, names: Set<string>, bindings: Map<string, Type<any>>): void
{
    const actual: Type<any> = widen(argument) ?? argument;
    if (parameter.kind === 'typeParam' || parameter.kind === 'typeRef' && !parameter.base && !parameter.typeArgs?.length && parameter.name && names.has(parameter.name))
    {
        const name = (parameter as { name: string }).name;
        if (!bindings.has(name))
            bindings.set(name, actual.kind === 'literal' ? actual.parent : actual);
        return;
    }
    // a callback: `(value: T) => U` against the lambda's own function type
    if (parameter.kind === 'function' && actual.kind === 'function')
    {
        bindTypeParams(parameter.returnType, actual.returnType, names, bindings);
        parameter.parameters.forEach((callbackParameter, i) => { if (actual.parameters[i]) bindTypeParams(callbackParameter.type, actual.parameters[i]!.type, names, bindings); });
        return;
    }
    if (parameter.kind === 'typeRef' && actual.kind === 'typeRef' && parameter.typeArgs && actual.typeArgs)
        parameter.typeArgs.forEach((typeArg, i) => { if (actual.typeArgs![i]) bindTypeParams(typeArg, actual.typeArgs![i]!, names, bindings); });
}

/**
 * Generic function / method call: the type arguments are the explicit ones (`f<number>(x)`) or are
 * inferred from the argument types. Returns the specialized function type (or `fn` when not generic).
 */
function specializeGenericCall(fn: FunctionType<any>, expression: CallExpression<any, any>, context: TypeInferenceContext<any>): FunctionType<any>
{
    if (!fn.typeParams?.length)
        return fn;
    const explicit = (expression.typeArgs ?? []) as Type<any>[];
    const names = new Set(fn.typeParams.map(param => param.name));
    const bindings = new Map<string, Type<any>>();
    fn.typeParams.forEach((param, i) => { if (explicit[i]) bindings.set(param.name, explicit[i]!); });
    fn.parameters.forEach((parameter, i) =>
    {
        const argument = expression.arguments[i] as ExpressionLite | undefined;
        const argumentType = argument ? context.getType(argument) : undefined;
        if (argumentType)
            bindTypeParams(parameter.type, argumentType, names, bindings);
    });
    return specializeFunction(fn, fn.typeParams.map(param => bindings.get(param.name) ?? (param.constraint ?? unknownType)));
}


/** the declared signature of the function a call targets (before generic specialization), if it can be told early */
function calleeSignature(expression: CallExpression<any, any>, context: TypeInferenceContext<any>, previous: (Located & ExpressionLite) | undefined): FunctionType<any> | undefined
{
    if (!expression.source)
    {
        const name = (expression.method as { name?: unknown }).name;
        const type = typeof name === 'string' ? context.lookupVariable(name)?.type : undefined;
        return type?.kind === 'function' ? type : undefined;
    }
    const sourceType = previous ? context.getType(previous) : undefined;
    const method = (expression.method as { value?: unknown }).value;
    if (!sourceType || typeof method !== 'string')
        return undefined;
    const member = TypeInferenceMemberExpressionWalkerPlugin.getMember(sourceType, method, context, expression.loc!);
    return member?.kind === 'function' ? member : undefined;
}
