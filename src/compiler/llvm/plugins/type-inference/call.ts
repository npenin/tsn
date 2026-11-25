import { classStructName } from '../../../semantic/plugins/type-inference/_inheritance.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { CallExpression } from '../../../../parser/expressions/call-expression.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { llvmVoidType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';
import { getActiveSemanticVariableType, getInferredLLVMType, getSemanticType, lowerSemanticType, registerSemanticIndexType, resolveTypeReference } from './inferred-type.js';
import { BuiltInTypes } from '../../../semantic/plugins/type-inference/_types.js';

function classConstructorType(
    context: LLVMTypeInferenceContext,
    name: string,
    semanticType: Type<LLVMIRType> | undefined
): Type<LLVMIRType> | undefined
{
    const builtinType = BuiltInTypes[name as keyof typeof BuiltInTypes] as Type<LLVMIRType> | undefined;
    const typeRef = semanticType?.kind === 'typeRef'
        ? semanticType
        : builtinType?.kind === 'typeRef' ? builtinType : undefined;
    let resolvedType = semanticType ?? builtinType;
    while (resolvedType?.kind === 'typeRef' && resolvedType.base)
        resolvedType = resolvedType.base;
    if (resolvedType?.kind === 'native' && resolvedType.native.kind === 'struct')
        return { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: resolvedType.native.name, fields: new Map() } } };
    if (resolvedType?.kind !== 'class')
        return undefined;

    const className = typeRef?.name ?? resolvedType.name;
    registerSemanticIndexType(context, typeRef);

    return {
        kind: 'native',
        native: { kind: 'ptr', to: { kind: 'struct', name: classStructName(className), fields: new Map() } },
    };
}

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
            const inferredType = getInferredLLVMType(context, expression);
            let returnType: Type<LLVMIRType> | undefined = inferredType;
            // `Array.isArray(x)`: `Array` is not a value; the answer is a boolean
            if ((expression.source as { name?: unknown } | undefined)?.name === 'Array' && walker.getFunctionName(expression.method) === 'isArray')
            {
                for (const arg of expression.arguments)
                    augmentResults(context, walker.llvmInferType(arg as ASTNode as LocatedASTNode, context, walker));
                context.setType(expression, { kind: 'native', native: { kind: 'i1' } });
                return context;
            }
            if (expression.source)
            {
                augmentResults(context, walker.llvmInferType(expression.source as ASTNode as LocatedASTNode, context, walker));
                augmentResults(context, walker.llvmInferType(expression.method as ASTNode as LocatedASTNode, context, walker));
                const methodName = walker.getFunctionName(expression.method);
                let sourceType = getSemanticType(context, expression.source);
                if (!sourceType && 'name' in expression.source)
                    sourceType = getActiveSemanticVariableType(context, expression.source.name);
                sourceType = resolveTypeReference(context, sourceType);
                const sourceName = 'name' in expression.source && typeof expression.source.name === 'string'
                    ? expression.source.name
                    : undefined;
                const isStaticAccess = sourceName !== undefined
                    && sourceType?.kind === 'class'
                    && (sourceName === sourceType.name || sourceName === `#${sourceType.name}`);
                const structuralMemberType = methodName && sourceType?.kind === 'class' && sourceType.instanceType.kind === 'object'
                    ? (isStaticAccess
                        ? sourceType.staticType.properties.get(methodName)?.type
                        : sourceType.instanceType.properties.get(methodName)?.type)
                    : methodName && sourceType?.kind === 'object'
                        ? sourceType.properties.get(methodName)?.type
                        : methodName && sourceType?.kind === 'native'
                            ? (sourceType.native as any).members?.get(methodName)?.type
                            : undefined;
                // Fall back to the callee type computed by semantic inference
                // (it already resolved members of imported classes).
                const semanticMethodType = getSemanticType(context, expression.method);
                const memberType = structuralMemberType
                    ?? (semanticMethodType?.kind === 'function' ? semanticMethodType : undefined);
                if (memberType?.kind === 'function')
                {
                    const loweredReturnType = memberType.returnType
                        ? lowerSemanticType(memberType.returnType, context)
                        : { kind: 'native', native: llvmVoidType } as const;
                    const parameters: { name: string; type: LLVMIRType }[] = [];
                    let parametersLowered = true;
                    for (const parameter of memberType.parameters)
                    {
                        const parameterType = lowerSemanticType(parameter.type, context);
                        if (parameterType?.kind !== 'native')
                        {
                            parametersLowered = false;
                            break;
                        }
                        parameters.push({ name: String(parameter.name), type: parameterType.native });
                    }

                    if (loweredReturnType?.kind === 'native' && parametersLowered)
                    {
                        context.setType(expression.method, {
                            kind: 'native',
                            native: {
                                kind: 'function',
                                returnType: loweredReturnType.native,
                                parameters,
                            },
                        });
                        returnType ??= loweredReturnType;
                    }
                }
            }
            else if (expression.method.type === 'const')
            {
                const f = context.lookupVariable(expression.method.value);
                const nativeFunction = f?.type.kind === 'native' && f.type.native.kind === 'function'
                    ? f.type.native
                    : undefined;
                let semanticCalleeType = getSemanticType(context, expression.method)
                    ?? getActiveSemanticVariableType(context, expression.method.value);
                const constructorType = classConstructorType(context, expression.method.value, semanticCalleeType);
                returnType ??= constructorType
                    ?? (nativeFunction
                        ? { kind: 'native', native: nativeFunction.returnType }
                        : f?.type.kind === 'function' ? f.type.returnType : undefined);
                if (f)
                    context.setType(expression.method, f.type);
            }
            else
            {
                // a lambda called where it is written (`((a) => ...)(x)`): its body is inferred here, the call has the type of its result
                if ((expression.method as { type?: unknown }).type === 'function-declaration')
                {
                    augmentResults(context, walker.llvmInferType(expression.method as ASTNode as LocatedASTNode, context, walker));
                    const semanticCall = getSemanticType(context, expression);
                    const loweredCall = semanticCall ? lowerSemanticType(semanticCall, context) : undefined;
                    if (loweredCall)
                        returnType ??= loweredCall;
                }
                const methodName = walker.getFunctionName(expression.method);
                let semanticMethodType = methodName
                    ? getActiveSemanticVariableType(context, methodName)
                    : undefined;
                if (methodName)
                    returnType ??= classConstructorType(context, methodName, semanticMethodType);
                while (semanticMethodType?.kind === 'typeRef' && semanticMethodType.base)
                    semanticMethodType = semanticMethodType.base;
                if (semanticMethodType?.kind === 'class')
                    returnType ??= {
                        kind: 'native',
                        native: { kind: 'ptr', to: { kind: 'struct', name: classStructName(semanticMethodType.name), fields: new Map() } },
                    };

                const methodType = getInferredLLVMType(context, expression.method)
                    ?? (semanticMethodType ? lowerSemanticType(semanticMethodType, context) : undefined);
                if (methodType)
                {
                    context.setType(expression.method, methodType);
                    if (methodType.kind === 'native' && methodType.native.kind === 'function')
                        returnType ??= { kind: 'native', native: methodType.native.returnType };
                }
            }

            for (const arg of expression.arguments)
            {
                augmentResults(context, walker.llvmInferType(arg as ASTNode as LocatedASTNode, context, walker));
            }

            const functionName = walker.getFunctionName(expression.method);

            // if (functionName)
            //     returnType = context.functionReturnTypes.get(functionName);

            // a call of an imported generic function: what semantic inference found, lowered
            if (!returnType)
            {
                const semanticCall = getSemanticType(context, expression);
                returnType = semanticCall ? lowerSemanticType(semanticCall, context) : undefined;
            }

            if (!returnType)
                {
                const semanticCall = getSemanticType(context, expression);
                return context.reportRecoverableError(`Unable to infer return type for call expression ${functionName} (semantic type: ${semanticCall ? JSON.stringify(semanticCall, (key, value) => key === 'loc' || key === 'properties' ? undefined : value).slice(0, 200) : 'none'})`, expression.loc);
            }

            context.setType(expression, returnType);
            return context;
        })
{
}
