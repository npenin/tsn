import type { CompilerResult, ILLVMEmitPlugin, LLVMEmitPlugin } from '../../emit-plugin.js';
import { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import { emitECMAScriptStringLiteral } from './string-emit.js';
import { boxingEnabled, callValueFunction, isValuePointer } from '../value-emit.js';
import { coerceNumeric } from '../../numeric-coerce.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';

import { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import { callClosure, closurePointer, closureStruct } from '../statements/closure.js';
import { ensureFunctionDeclared } from '../statements/vtable.js';
import { ensureJSObjectRuntime, classOf, readProperty, asPointer, callPointer, jsObjectPointer, lookupMethod, plainClassOf } from '../statements/plain-class.js';
import { padArguments, concreteForSlot, convertArgument, convertResult, isSlotType, undefinedFor } from '../erasure.js';
import { emitTruthiness } from '../../truthiness.js';
import { emitVirtualCall, semanticClass } from '../statements/vtable.js';
import { definingRegisteredClass, lookupRegisteredClass } from '../../../semantic/plugins/type-inference/_inheritance.js';
import { CallExpression } from '../../../../parser/expressions/call-expression.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { f64Type, i32Type, isValue, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { ASTNode, ASTNoPhaseSupport, Located, LocatedASTNode, PipelineContext, PipelineRunResult } from '../../../../index.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';
import { Uint8ArrayClassType } from '../../../semantic/plugins/type-inference/_types.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import { getActiveSemanticVariableType, getSemanticType, lowerSemanticType, resolveTypeReference } from '../type-inference/inferred-type.js';
import { emitCollectionCall, isCollectionCall } from './collection-emit.js';
import { arrayCallbackMethods, emitArrayMethod, emitArraySlice } from './array-methods-emit.js';
import { arrayElementType, emitArrayPop, emitArrayPush, emitArrayValues, isLLVMArrayType } from './array-emit.js';

export class CallEmitPlugin implements ILLVMEmitPlugin<Located & CallExpression<any, any>>
{
    can_walk(expression: ExpressionLite | Statement): expression is Located & (CallExpression<any, any>)
    {
        return 'type' in expression && expression.type === 'call';
    }

    walk(expression: Located & (CallExpression<any, any>), context: PipelineContext<any>, walker: ASTNoPhaseSupport): PipelineRunResult<LocatedASTNode>
    {
        if (expression.source)
        {
            const sourceResult = walker.walk(expression.source as ExpressionLite as LocatedASTNode, context, walker);
            if (!sourceResult || !sourceResult.success)
            {
                return sourceResult || { success: false, errors: [{ message: 'Failed to emit call source' }], warnings: [] };
            }
        }

        for (const arg of expression.arguments)
        {
            const argResult = walker.walk(arg as ExpressionLite as LocatedASTNode, context, walker);
            if (!argResult || !argResult.success || !argResult.output)
            {
                return argResult || context.reportRecoverableError('Failed to emit call argument');
            }
        }

        return context;
    }

    can_emit(expression: ExpressionLite | Statement | Type<any>): expression is Located & (CallExpression<any, any>)
    {
        return 'type' in expression && expression.type === 'call';
    }

    /** `Object.keys/values/entries(o)`: the arrays are built by the `ObjectRuntime` runtime from the property table */
    private emitObjectEnumeration(expression: Located & (CallExpression<any, any>), methodName: string, context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        ensureJSObjectRuntime(context);
        const name = `ObjectRuntime.${methodName}`;
        const runtime = ensureFunctionDeclared(context, name);
        if (!runtime)
            return context.reportRecoverableError(`${name} is not available`, expression.loc);
        const emitted = walker.emit(expression.arguments[0] as ASTNode as LocatedASTNode, context, walker);
        if (!emitted.success || !isValue(emitted.output))
            return emitted.success ? context.reportRecoverableError(`Object.${methodName} argument did not produce a value`, expression.loc) : emitted;
        const result = context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'call', result,
            func: { kind: 'var', name, type: { kind: 'function', returnType: runtime.returnType, parameters: runtime.parameters } },
            args: [asPointer(context, emitted.output, runtime.parameters[0]!.type)],
            type: runtime.returnType,
        });
        return context.pass({ kind: 'ssa', name: result, type: runtime.returnType });
    }

    /** `Object.assign(target, ...sources)`: `JSObject.assign(target, source)` for each source; the value is `target` */
    private emitObjectAssign(expression: Located & (CallExpression<any, any>), context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        ensureJSObjectRuntime(context);
        const assign = ensureFunctionDeclared(context, 'JSObject.assign');
        if (!assign)
            return context.reportRecoverableError('JSObject.assign is not available', expression.loc);
        const values: LLVMIRValue[] = [];
        for (const argument of expression.arguments)
        {
            const emitted = walker.emit(argument as ASTNode as LocatedASTNode, context, walker);
            if (!emitted.success || !isValue(emitted.output))
                return emitted.success ? context.reportRecoverableError('Object.assign argument did not produce a value', expression.loc) : emitted;
            values.push(emitted.output);
        }
        const targetType = assign.parameters[0]!.type;
        const target = values[0]!;
        for (const source of values.slice(1))
            context.currentBlock!.instructions.push({
                kind: 'call',
                func: { kind: 'var', name: 'JSObject.assign', type: { kind: 'function', returnType: assign.returnType, parameters: assign.parameters } },
                args: [asPointer(context, target, targetType), asPointer(context, source, assign.parameters[1]!.type)],
                type: assign.returnType,
            });
        return context.pass(target);
    }

    /** `a?.m(args)`: the call runs only when `a` is present, else the result is `undefined` */
    private emitOptionalCall(expression: Located & (CallExpression<any, any>), context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        const sourceResult = walker.emit(expression.source as ASTNode as LocatedASTNode, context, walker);
        if (!sourceResult?.success || !sourceResult.output || !isValue(sourceResult.output))
            return sourceResult ?? context.reportRecoverableError('Failed to emit source expression');
        const source = sourceResult.output;
        const resultType = (context.getType(expression) ?? i32Type) as LLVMIRType;
        const instructions = () => context.currentBlock!.instructions;
        const present = source.type.kind === 'ptr' ? emitTruthiness(source, context) : undefined;
        const bodyLabel = context.nextLabel('optcall_body'), endLabel = context.nextLabel('optcall_end');
        const hasValue = resultType.kind !== 'void';
        let slotValue: LLVMIRValue | undefined;
        if (hasValue)
        {
            const slot = context.nextSSA();
            instructions().push({ kind: 'alloca', result: slot, type: resultType });
            slotValue = { kind: 'ssa', name: slot, type: { kind: 'ptr', to: resultType } };
            instructions().push({ kind: 'store', value: undefinedFor(resultType), ptr: slotValue });
        }
        if (present)
            instructions().push({ kind: 'condbr', condition: present, thenLabel: bodyLabel, elseLabel: endLabel }, { kind: 'label', text: bodyLabel });
        context.precomputed.set(expression.source as object, source);
        expression.optional = false;
        let result: CompilerResult;
        try
        {
            result = this.emit(expression, context, walker);
        }
        finally
        {
            expression.optional = true;
            context.precomputed.delete(expression.source as object);
        }
        if (!result.success)
            return result;
        if (hasValue && result.output && isValue(result.output))
            instructions().push({ kind: 'store', value: coerceNumeric(result.output, resultType, context) ?? result.output, ptr: slotValue! });
        if (present)
            instructions().push({ kind: 'br', label: endLabel }, { kind: 'label', text: endLabel });
        if (!hasValue)
            return result;
        const loaded = context.nextSSA();
        instructions().push({ kind: 'load', result: loaded, type: resultType, ptr: slotValue! });
        return context.pass({ kind: 'ssa', name: loaded, type: resultType });
    }

    emit(expression: Located & (CallExpression<any, any>), context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        if (expression.optional && expression.source)
            return this.emitOptionalCall(expression, context, walker);
        const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
        const sourceName = expression.source && 'name' in expression.source
            && typeof expression.source.name === 'string'
            ? expression.source.name
            : undefined;
        let sourceSemanticType = expression.source && typeContext
            ? getSemanticType(typeContext, expression.source)
            : undefined;
        if (!sourceSemanticType && sourceName && typeContext)
            sourceSemanticType = getActiveSemanticVariableType(typeContext, sourceName);
        if (typeContext)
            sourceSemanticType = resolveTypeReference(typeContext, sourceSemanticType);
        const methodName = expression.method.type === 'const'
            ? String(expression.method.value)
            : expression.method.type === 'param'
                ? expression.method.name
                : undefined;
        if (!methodName)
            return context.reportRecoverableError(`Only constant method calls can be emitted directly, got ${expression.method.type}`);

        const superTarget = (expression as { superTarget?: string }).superTarget;
        if (methodName === 'super' && superTarget && !expression.source)
            return this.emitSuperCall(expression, superTarget, context, walker);
        if (superTarget && (expression.source as { name?: unknown } | undefined)?.name === 'super')
            return this.emitSuperMethodCall(expression, methodName, superTarget, context, walker);

        if (sourceName === 'Object' && methodName === 'assign' && expression.arguments.length >= 1)
            return this.emitObjectAssign(expression, context, walker);

        if (sourceName === 'Object' && (methodName === 'keys' || methodName === 'values' || methodName === 'entries') && expression.arguments.length === 1)
            return this.emitObjectEnumeration(expression, methodName, context, walker);

        let sourceValue: LLVMIRValue | undefined;
        const staticClassName = sourceSemanticType?.kind === 'class'
            && (sourceName === sourceSemanticType.name
                || sourceName === `#${sourceSemanticType.name}`
                || sourceSemanticType.staticType.kind === 'object'
                    && sourceSemanticType.staticType.properties.has(methodName)
                    && (sourceSemanticType.instanceType.kind !== 'object'
                        || !sourceSemanticType.instanceType.properties.has(methodName)))
            ? sourceSemanticType.name
            : undefined;

        if (expression.source && !staticClassName)
        {
            const sourceResult = walker.emit(expression.source as ASTNode as LocatedASTNode, context, walker);
            if (!sourceResult?.success || !sourceResult.output)
            {
                return sourceResult || { success: false, errors: [{ message: 'Failed to emit call source' }], warnings: [] };
            }
            if (!isValue(sourceResult.output))
                return context.reportRecoverableError('Call source did not produce a value', expression.loc);
            sourceValue = sourceResult.output;
        }

        if (!expression.source)
        {
            const closureVariable = context.lookupVariable(methodName) as ({ isGlobal?: boolean; isExternal?: boolean; ssa?: string; type: { kind: string; native?: LLVMIRType } } | undefined);
            // an imported function is a direct call of its symbol, not a closure value
            const isClosure = !closureVariable?.isExternal && closureVariable?.type.kind === 'native' && closureVariable.type.native?.kind === 'ptr'
                && closureVariable.type.native.to.kind === 'struct' && closureVariable.type.native.to.name === closureStruct.name;
            if (isClosure)
                return this.emitClosureCall(expression, methodName, context, walker);
        }

        const plainClass = sourceValue && !staticClassName ? plainClassOf(context, expression.source) : undefined;
        const plainMember = plainClass?.instanceType.kind === 'object' ? plainClass.instanceType.properties.get(methodName) : undefined;
        // `x.toString()` on a value nothing declares `toString` for: an `any` box asks its tag, a plain object is `[object Object]`
        if (sourceValue && expression.source && !staticClassName && methodName === 'toString' && !expression.arguments?.length && !plainMember)
        {
            if (boxingEnabled(context) && isValuePointer(sourceValue.type))
                return context.pass(callValueFunction(context, 'toString', [sourceValue], { kind: 'ptr', to: { kind: 'struct', name: 'class.ECMAScriptString', fields: new Map() } }));
            if (sourceValue.type.kind === 'ptr' && sourceValue.type.to.kind === 'struct' && sourceValue.type.to.name === 'class.JSObject')
                return context.pass(emitECMAScriptStringLiteral(new ConstantExpression('[object Object]'), context));
        }
        // `object.f(x)` where `f` is a function-valued property of a plain object (literal / interface)
        if (sourceValue && !staticClassName && !plainClass && !classOf(context, expression.source)
            && sourceValue.type.kind === 'ptr' && sourceValue.type.to.kind === 'struct' && sourceValue.type.to.name === 'class.JSObject')
        {
            const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
            const callee = typeContext ? getSemanticType(typeContext, expression.method) : undefined;
            if (callee?.kind === 'function' && typeContext)
                return this.emitObjectFunctionCall(expression, methodName, callee, sourceValue, context, walker);
        }
        if (plainClass && sourceValue && plainMember?.type.kind === 'function')
            return this.emitPlainMethodCall(expression, methodName, plainMember.type, sourceValue, context, walker);


        // `import { f as g }`: the symbol keeps its exported name
        let emittedMethodName = expression.source ? methodName : context.resolveName(methodName);
        let virtualSlot = -1;
        const argValues: LLVMIRValue[] = [];
        if (staticClassName)
            emittedMethodName = `${staticClassName}.${methodName}`;
        if (sourceValue && expression.source)
        {
            // a string literal receiver (`"a/b".split("/")`) is an ECMAScriptString object like any string value
            const literalReceiver = sourceSemanticType?.kind === 'literal' && sourceSemanticType.parent.kind === 'primitive' && sourceSemanticType.parent.name === 'string';
            const receiverType = literalReceiver
                ? { kind: 'ptr', to: { kind: 'struct', name: 'class.ECMAScriptString', fields: new Map() } } as LLVMIRType
                : context.getType(expression.source);
            if (isCollectionCall(receiverType, methodName))
                return emitCollectionCall(expression, methodName, sourceValue, context, walker);
            if (isLLVMArrayType(receiverType) && methodName === 'pop')
            {
                const popElementType = arrayElementType(context, expression.source);
                if (!popElementType)
                    return context.reportRecoverableError('Unable to determine array element type for pop()', expression.loc);
                return context.pass(emitArrayPop(context, sourceValue, popElementType));
            }
            if (isLLVMArrayType(receiverType) && methodName === 'slice')
                return emitArraySlice(expression, sourceValue, context, walker);
            if (isLLVMArrayType(receiverType) && arrayCallbackMethods.has(methodName))
                return emitArrayMethod(expression, methodName, sourceValue, context, walker);
            if (isLLVMArrayType(receiverType) && methodName === 'push')
            {
                for (const arg of expression.arguments)
                {
                    const argResult = walker.emit(arg as ASTNode as LocatedASTNode, context, walker);
                    if (!argResult?.success || !argResult.output || !isValue(argResult.output))
                        return argResult || context.reportRecoverableError('Array push argument did not produce a value', expression.loc);
                    argValues.push(argResult.output);
                }
                const newLength = emitArrayPush(context, sourceValue, argValues, arrayElementType(context, expression.source));
                // `push` returns a `number`
                return context.pass(coerceNumeric(newLength, f64Type, context) ?? newLength);
            }
            if (!staticClassName && receiverType?.kind === 'ptr' && receiverType.to.kind === 'struct')
            {
                let className = receiverType.to.name.replace(/^%?class\./, '');
                virtualSlot = semanticClass(context, className)?.virtualSlots?.indexOf(methodName) ?? -1;
                const definer = this.definingClassName(context, sourceSemanticType?.kind === 'class' ? sourceSemanticType : lookupRegisteredClass(className), methodName);
                if (definer)
                    className = definer;
                emittedMethodName = `${className}.${methodName}`;
                const declared = context.module.functions.find(func => func.name === emittedMethodName)?.parameters[0];
                argValues.push(declared?.name === 'this' ? this.upcastPointer(sourceValue, declared.type, context) : sourceValue);
            }
        }

        // string methods are typed with `number` parameters but implemented with `u32`: use the compiled signature
        const methodFunction = context.module.functions.find(func => func.name === emittedMethodName)
            ?? (emittedMethodName.startsWith('ECMAScriptString.') ? ensureFunctionDeclared(context, emittedMethodName) : undefined);
        let inferredFuncType = context.getType(expression.method);
        // function values lower to closures; a call by name of a known function still needs its plain signature
        if ((!inferredFuncType || inferredFuncType.kind === 'ptr' && inferredFuncType.to.kind === 'struct' && inferredFuncType.to.name === closureStruct.name) && typeContext)
        {
            let semantic = getSemanticType(typeContext, expression.method);
            if (semantic?.kind !== 'function' && !expression.source)
            {
                const byName = getActiveSemanticVariableType(typeContext, methodName);
                semantic = byName ? resolveTypeReference(typeContext, byName) : semantic;
            }
            const lowerPart = (type: Type<any>): LLVMIRType | undefined =>
            {
                const lowered = lowerSemanticType(type, typeContext);
                return lowered?.kind === 'native' ? lowered.native : undefined;
            };
            if (semantic?.kind === 'function')
            {
                const returnPart = lowerPart(semantic.returnType);
                const parameterParts = semantic.parameters.map(parameter => ({ name: String(parameter.name), type: lowerPart(parameter.type) }));
                inferredFuncType = returnPart && parameterParts.every(parameter => parameter.type)
                    ? { kind: 'function', returnType: returnPart, parameters: parameterParts as { name: string; type: LLVMIRType }[] }
                    : undefined;
            }
        }
        const hasReceiver = sourceValue !== undefined && emittedMethodName !== methodName && !staticClassName;
        const methodHasReceiver = hasReceiver && methodFunction?.parameters[0]?.name === 'this';
        const funcType = methodFunction && methodHasReceiver
            ? { kind: 'function' as const, returnType: methodFunction.returnType, parameters: methodFunction.parameters }
            : inferredFuncType?.kind === 'function'
                ? inferredFuncType
                : methodFunction
                    ? { kind: 'function' as const, returnType: methodFunction.returnType, parameters: methodFunction.parameters }
                    : undefined;
        if (funcType?.kind !== 'function')
        {
            const constructorType = context.getType(expression.method);
            if (!expression.source
                && constructorType?.kind === 'ptr'
                && constructorType.to.kind === 'struct')
            {
                const className = constructorType.to.name.replace(/^%?class\./, '');
                const constructorName = `${className}.constructor`;
                const constructor = context.module.functions.find(func => func.name === constructorName);
                const semanticContext = context.executedPhases.inferType as TypeInferenceContext<LLVMIRType> | undefined;
                const classInfo = semanticContext?.lookupVariable(className)?.type
                    ?? (className === 'Uint8Array' ? Uint8ArrayClassType : undefined);
                const constructorInfo = classInfo?.kind === 'class' ? classInfo.constructors[0] : undefined;
                if (!constructor && !constructorInfo)
                    return context.reportRecoverableError(`No constructor signature found for '${className}'`, expression.loc);

                const instance = context.nextSSA();
                context.currentBlock!.instructions.push({
                    kind: 'alloca',
                    result: instance,
                    type: constructorType.to,
                });
                const instanceValue: LLVMIRValue = { kind: 'ssa', name: instance, type: constructorType };
                const constructorArgs: LLVMIRValue[] = [instanceValue];
                for (let i = 0; i < expression.arguments.length; i++)
                {
                    const argResult = walker.emit(expression.arguments[i] as ASTNode as LocatedASTNode, context, walker);
                    if (!argResult?.success || !argResult.output || !isValue(argResult.output))
                        return argResult || context.reportRecoverableError(`Failed to emit constructor argument ${i}`, expression.loc);

                    const semanticParameter = constructorInfo?.parameters[i]?.type;
                    const loweredParameter = semanticParameter
                        ? lowerSemanticType(semanticParameter, context.executedPhases.llvmInferType as LLVMTypeInferenceContext)
                        : undefined;
                    const parameterType = constructor?.parameters[i + 1]?.type
                        ?? (loweredParameter?.kind === 'native' ? loweredParameter.native : undefined);
                    if (!parameterType)
                        return context.reportRecoverableError(`Constructor '${className}' does not accept argument ${i}`, expression.loc);
                    const argValue = argResult.output.type.kind === parameterType.kind
                        ? argResult.output
                        : this.coerceIntegerArgument(argResult.output, parameterType, context);
                    if (!argValue)
                        return context.reportRecoverableError(`Cannot pass ${argResult.output.type.kind} to constructor parameter ${i} of type ${parameterType.kind}`, expression.loc);
                    constructorArgs.push(argValue);
                }

                const constructorParameters = constructor?.parameters ?? [
                    { name: 'this', type: constructorType },
                    ...constructorInfo!.parameters.map((parameter, i) =>
                    {
                        const lowered = lowerSemanticType(parameter.type, context.executedPhases.llvmInferType as LLVMTypeInferenceContext);
                        const parameterType = lowered?.kind === 'native' ? lowered.native : constructorArgs[i + 1]!.type;
                        return { name: String(parameter.name), type: parameterType };
                    }),
                ];
                const constructorReturnType = constructor?.returnType ?? { kind: 'void' as const };
                context.currentBlock!.instructions.push({
                    kind: 'call',
                    func: {
                        kind: 'var',
                        name: constructorName,
                        type: {
                            kind: 'function',
                            returnType: constructorReturnType,
                            parameters: constructorParameters,
                        },
                    },
                    args: constructorArgs,
                    type: constructorReturnType,
                });
                return context.pass(instanceValue);
            }

            if (emittedMethodName === 'String.concat')
            {
                return context.reportRecoverableError(
                    'String concatenation through the legacy String runtime is unsupported while string lowering is disabled; use ECMAScriptString explicitly',
                    expression.loc
                );
            }

            return context.reportUnrecoverableError(`Unable to determine function type for call to ${emittedMethodName}`);
        }
        if (!context.module.functions.some(func => func.name === emittedMethodName))
        {
            context.module.functions.unshift({
                kind: 'function',
                name: emittedMethodName,
                returnType: funcType.returnType,
                parameters: funcType.parameters,
                blocks: [],
                linkage: 'external',
            });
        }

        const firstExplicitParameter = methodHasReceiver ? 1 : 0;
        let semanticMethodType = typeContext ? getSemanticType(typeContext, expression.method) : undefined;
        // an imported function: its declared signature (rest parameters)
        if (semanticMethodType?.kind !== 'function' && typeContext && !expression.source)
            semanticMethodType = getActiveSemanticVariableType(typeContext, methodName) ?? semanticMethodType;
        const callableSemanticType = semanticMethodType?.kind === 'function'
            ? semanticMethodType
            : staticClassName && sourceSemanticType?.kind === 'class'
                && sourceSemanticType.staticType.kind === 'object'
                ? sourceSemanticType.staticType.properties.get(methodName)?.type
                : undefined;
        const restParameter = callableSemanticType?.kind === 'function'
            ? callableSemanticType.parameters.find(parameter => parameter.rest)
            : undefined;
        const restParameterIndex = restParameter
            ? callableSemanticType!.kind === 'function'
                ? callableSemanticType!.parameters.indexOf(restParameter)
                : -1
            : -1;
        const restValues: LLVMIRValue[] = [];
        for (let i = 0; i < expression.arguments.length; i++)
        {
            const arg = expression.arguments[i];
            const argResult = walker.emit(arg as ASTNode as LocatedASTNode, context, walker);
            if (!argResult || !argResult.success || !argResult.output)
            {
                return argResult || { success: false, errors: [{ message: 'Failed to emit call argument' }], warnings: [] };
            }
            let actualValue = argResult.output;
            if (!isValue(actualValue))
                return context.reportUnrecoverableError('Call argument did not produce a value');

            if (restParameter && i >= restParameterIndex)
            {
                restValues.push(actualValue);
                continue;
            }

            const parameterType = funcType.parameters[i + firstExplicitParameter]?.type;
            if (!parameterType)
                return context.reportUnrecoverableError(`Missing parameter type ${i} for call to ${emittedMethodName}`);

            if (isSlotType(parameterType) && !isSlotType(actualValue.type))
                actualValue = convertArgument(context, concreteForSlot(context, actualValue, typeContext ? getSemanticType(typeContext, arg as ASTNode as LocatedASTNode) : undefined), parameterType);
            else if (actualValue.type.kind === 'ptr' && parameterType.kind === 'ptr')
                actualValue = this.upcastPointer(actualValue, parameterType, context);
            if (actualValue.type.kind !== parameterType.kind)
            {
                const coerced = this.coerceIntegerArgument(actualValue, parameterType, context);
                if (!coerced)
                    return context.reportUnrecoverableError(`Expected argument ${i} to be ${JSON.stringify(funcType.parameters[i])} but got ${JSON.stringify(actualValue.type)}`);

                actualValue = coerced;
            }

            // const importMap = getStdlibImportMap(context);
            // const importInfo = importMap?.get(methodName);
            // const paramType = importInfo?.params?.[argValues.length];
            // const expectsCString = typeof paramType === 'string' && paramType.includes('i8*');
            // const isStringLiteral = arg instanceof ConstantExpression && typeof arg.value === 'string';
            // const isStringValue = isStringLiteral || (context.getType(arg)?.internalType?.includes('%class.ECMAScriptString') ?? false);
            // if (expectsCString && isStringValue)
            // {
            //     const conversionResult = context.nextSSA();
            //     context.emit(`${conversionResult} = call i8* @__ecmascript_string_to_cstring(%class.ECMAScriptString* ${argValue})`);
            //     actualValue = conversionResult;
            //     argType = 'i8*';
            // }

            argValues.push(actualValue);
        }

        // missing trailing arguments are `undefined` (default parameters test for it in the callee)
        if (!restParameter)
        {
            const missing = funcType.parameters.slice(argValues.length);
            for (const parameter of missing)
            {
                const t = parameter.type;
                argValues.push(t.kind === 'double' || t.kind === 'float' ? { kind: 'const-float', value: NaN, type: t }
                    : t.kind === 'ptr' || t.kind === 'cstring' ? { kind: 'const-null', type: t }
                        : { kind: 'const-int', value: -1, type: t });
            }
        }

        if (restParameter)
        {
            const arrayType = restParameter.type.kind === 'typeRef'
                ? restParameter.type.typeArgs?.[0]
                : undefined;
            const loweredElementType = arrayType && typeContext
                ? lowerSemanticType(arrayType, typeContext)
                : undefined;
            const elementType = loweredElementType?.kind === 'native'
                ? loweredElementType.native
                : restValues[0]?.type;
            argValues.push(emitArrayValues(context, restValues, elementType));
        }

        const expectedType = (context.getType(expression) ?? i32Type) as LLVMIRType;
        // a generic callee returns a slot (`T`); the caller sees the concrete type
        const slotReturn = methodFunction !== undefined && isSlotType(methodFunction.returnType) && !isSlotType(expectedType);
        // the callee's real numeric return type wins over the semantic one (`number` is a double, `indexOf` returns an i32)
        const numericKinds = ['i1', 'i8', 'i16', 'i32', 'i64', 'u8', 'u16', 'u32', 'u64', 'float', 'double'];
        const calleeNumeric = methodFunction !== undefined && numericKinds.includes(methodFunction.returnType.kind)
            && numericKinds.includes(expectedType.kind) && methodFunction.returnType.kind !== expectedType.kind;
        // `indexOf` family: `-1` is a real result, so the u32 is read as signed
        const signedIndex = calleeNumeric && methodFunction!.returnType.kind === 'u32' && /\.(indexOf|lastIndexOf|search)$/.test(emittedMethodName);
        const returnType = signedIndex ? { kind: 'i32' as const } : slotReturn || calleeNumeric ? methodFunction!.returnType : expectedType;
        if (virtualSlot >= 0 && hasReceiver && methodHasReceiver)
        {
            const result = emitVirtualCall(context, argValues[0]!, virtualSlot, returnType, funcType.parameters.slice(1), argValues.slice(1));
            return context.pass(result ? convertResult(context, result, expectedType) : { kind: 'const-int', value: 0, type: i32Type });
        }
        const resultReg = returnType.kind === 'void' ? undefined : context.nextSSA();
        const callInstruction = {
            kind: 'call',
            ...(resultReg ? { result: resultReg } : {}),
            func: {
                kind: 'var',
                name: emittedMethodName,
                type: {
                    kind: 'function',
                    returnType,
                    parameters: hasReceiver && !methodHasReceiver
                        ? [{ name: 'this', type: sourceValue!.type }, ...funcType.parameters]
                        : funcType.parameters,
                },
            },
            args: argValues,
            type: returnType
        } as const;
        context.currentBlock!.instructions.push(callInstruction);
        return resultReg
            ? context.pass(convertResult(context, { kind: 'ssa', name: resultReg, type: returnType }, expectedType))
            : context.pass(callInstruction);
    }

    /**
     * `object.method(args)` on a plain class instance: the method is looked up on the object's prototype chain
     * at run time (`JSObject.get`) and called through the pointer found, `this` first.
     */
    private emitPlainMethodCall(expression: Located & CallExpression<any, any>, methodName: string, declaredType: Type<any>, receiver: LLVMIRValue, context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
        // the signature the method was compiled with (generic parameters are slots), not the specialized one at this call
        if (declaredType.kind !== 'function' || !typeContext)
            return context.reportRecoverableError(`Unable to determine the signature of method '${methodName}'`, expression.loc);
        const lowerPart = (type: Type<any>): LLVMIRType | undefined =>
        {
            const lowered = lowerSemanticType(type, typeContext);
            return lowered?.kind === 'native' ? lowered.native : undefined;
        };
        const lowerReturn = lowerPart(declaredType.returnType);
        const lowerParameters = declaredType.parameters.map(parameter => ({ name: String(parameter.name), type: lowerPart(parameter.type) }));
        if (!lowerReturn || lowerParameters.some(parameter => !parameter.type))
            return context.reportRecoverableError(`Unable to determine the signature of method '${methodName}'`, expression.loc);
        const signature = { returnType: lowerReturn, parameters: lowerParameters as { name: string; type: LLVMIRType }[] };

        const args: LLVMIRValue[] = [];
        for (let i = 0; i < expression.arguments.length; i++)
        {
            const argument = expression.arguments[i] as ASTNode as LocatedASTNode;
            const emitted = walker.emit(argument, context, walker);
            if (!emitted?.success || !emitted.output || !isValue(emitted.output))
                return emitted ?? context.reportRecoverableError(`Failed to emit argument ${i} of '${methodName}'`, expression.loc);
            const parameterType = signature.parameters[i]?.type;
            if (!parameterType)
                return context.reportRecoverableError(`Too many arguments for method '${methodName}'`, expression.loc);
            let value = emitted.output;
            if (isSlotType(parameterType) && !isSlotType(value.type))
                value = convertArgument(context, concreteForSlot(context, value, typeContext ? getSemanticType(typeContext, argument) : undefined), parameterType);
            else if (value.type.kind !== parameterType.kind)
                value = this.coerceIntegerArgument(value, parameterType, context) ?? value;
            args.push(value);
        }

        const callee = lookupMethod(context, receiver, methodName, signature.returnType, [{ name: 'this', type: jsObjectPointer }, ...signature.parameters]);
        const result = callPointer(context, callee, signature.returnType, [asPointer(context, receiver, jsObjectPointer), ...padArguments(args, signature.parameters)]);
        if (!result)
            return context.pass({ kind: 'const-int', value: 0, type: i32Type });
        return context.pass(convertResult(context, result, (context.getType(expression) ?? signature.returnType) as LLVMIRType));
    }

    /** `D*` passed where `B*` is expected (D extends B, B's fields are a prefix of D's): a bitcast. */
    private upcastPointer(value: LLVMIRValue, target: LLVMIRType, context: LLVMCodeGenContext): LLVMIRValue
    {
        // `any` / `unknown` boundary: box / unbox instead of a plain bitcast
        if (boxingEnabled(context) && isValuePointer(target) !== isValuePointer(value.type))
            return coerceNumeric(value, target, context) ?? value;
        if (value.type.kind !== 'ptr' || target.kind !== 'ptr')
            return value;
        const from = value.type.to, to = target.to;
        if (from.kind === 'struct' && to.kind === 'struct' && from.name === to.name)
            return value;
        if (from.kind !== 'struct' || to.kind !== 'struct')
            return value;
        const result = context.nextSSA();
        context.currentBlock!.instructions.push({ kind: 'cast', op: 'bitcast', result, value, toType: target });
        return { kind: 'ssa', name: result, type: target };
    }

    /** The class (receiver's class or one of its bases) that declares instance method `methodName`. */
    private definingClassName(context: LLVMCodeGenContext, receiver: Type<any> | undefined, methodName: string): string | undefined
    {
        return definingRegisteredClass(receiver?.kind === 'class' ? receiver : undefined, methodName)?.name;
    }

    /** `object.f(args)`: `f` is a closure stored in the object's property */
    private emitObjectFunctionCall(expression: Located & CallExpression<any, any>, name: string, callee: Type<any> & { kind: 'function' }, object: LLVMIRValue, context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext;
        const lowerPart = (type: Type<any>): LLVMIRType | undefined =>
        {
            const lowered = lowerSemanticType(type, typeContext);
            return lowered?.kind === 'native' ? lowered.native : undefined;
        };
        const returnType = lowerPart(callee.returnType);
        const parameters = callee.parameters.map(parameter => ({ name: String(parameter.name), type: lowerPart(parameter.type) }));
        if (!returnType || parameters.some(parameter => !parameter.type))
            return context.reportRecoverableError(`Unable to lower the signature of '${name}'`, expression.loc);
        const closure = readProperty(context, object, name, closurePointer);
        const args: LLVMIRValue[] = [];
        for (let i = 0; i < expression.arguments.length; i++)
        {
            const argument = expression.arguments[i] as ASTNode as LocatedASTNode;
            const emitted = walker.emit(argument, context, walker);
            if (!emitted?.success || !emitted.output || !isValue(emitted.output))
                return emitted ?? context.reportRecoverableError(`Failed to emit argument ${i}`, expression.loc);
            const parameterType = parameters[i]?.type;
            if (!parameterType)
                return context.reportRecoverableError(`Too many arguments for '${name}'`, expression.loc);
            let value = emitted.output;
            if (isSlotType(parameterType) && !isSlotType(value.type))
                value = convertArgument(context, concreteForSlot(context, value, getSemanticType(typeContext, argument)), parameterType);
            else if (value.type.kind !== parameterType.kind)
                value = this.coerceIntegerArgument(value, parameterType, context) ?? value;
            args.push(value);
        }
        const result = callClosure(context, closure, returnType, parameters as { name: string; type: LLVMIRType }[], padArguments(args, parameters as { type: LLVMIRType }[]));
        if (!result)
            return context.pass({ kind: 'const-int', value: 0, type: i32Type });
        return context.pass(convertResult(context, result, (context.getType(expression) ?? returnType) as LLVMIRType));
    }

    /** `f(args)` where `f` is a local variable holding a closure */
    private emitClosureCall(expression: Located & CallExpression<any, any>, name: string, context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
        const semantic = typeContext ? getSemanticType(typeContext, expression.method) ?? getActiveSemanticVariableType(typeContext, name) : undefined;
        const calleeSemantic = semantic && typeContext ? resolveTypeReference(typeContext, semantic) : undefined;
        if (calleeSemantic?.kind !== 'function' || !typeContext)
            return context.reportRecoverableError(`Unable to determine the signature of function value '${name}'`, expression.loc);
        const lowerPart = (type: Type<any>): LLVMIRType | undefined =>
        {
            const lowered = lowerSemanticType(type, typeContext);
            return lowered?.kind === 'native' ? lowered.native : undefined;
        };
        const returnType = lowerPart(calleeSemantic.returnType);
        const parameters = calleeSemantic.parameters.map(parameter => ({ name: String(parameter.name), type: lowerPart(parameter.type) }));
        if (!returnType || parameters.some(parameter => !parameter.type))
            return context.reportRecoverableError(`Unable to lower the signature of function value '${name}'`, expression.loc);

        const closure = walker.emit(Object.assign(new ParameterExpression(name), { loc: expression.loc }) as unknown as LocatedASTNode, context, walker);
        if (!closure.success || !closure.output || !isValue(closure.output))
            return closure.success ? context.reportRecoverableError(`Cannot read function value '${name}'`, expression.loc) : closure;

        const args: LLVMIRValue[] = [];
        // `...rest` parameter: the trailing arguments are collected into one array
        const restIndex = calleeSemantic.parameters.findIndex(parameter => parameter.rest);
        const restValues: LLVMIRValue[] = [];
        for (let i = 0; i < expression.arguments.length; i++)
        {
            const argument = expression.arguments[i] as ASTNode as LocatedASTNode;
            const emitted = walker.emit(argument, context, walker);
            if (!emitted?.success || !emitted.output || !isValue(emitted.output))
                return emitted ?? context.reportRecoverableError(`Failed to emit argument ${i}`, expression.loc);
            if (restIndex >= 0 && i >= restIndex)
            {
                restValues.push(emitted.output);
                continue;
            }
            const parameterType = parameters[i]?.type;
            if (!parameterType)
                return context.reportRecoverableError(`Too many arguments for function value '${name}'`, expression.loc);
            let value = emitted.output;
            if (isSlotType(parameterType) && !isSlotType(value.type))
                value = convertArgument(context, concreteForSlot(context, value, getSemanticType(typeContext, argument)), parameterType);
            else if (value.type.kind !== parameterType.kind)
                value = this.coerceIntegerArgument(value, parameterType, context) ?? value;
            args.push(value);
        }
        if (restIndex >= 0)
        {
            const restType = calleeSemantic.parameters[restIndex]!.type;
            const elementSemantic = restType.kind === 'typeRef' ? restType.typeArgs?.[0] : undefined;
            const loweredElement = elementSemantic ? lowerSemanticType(elementSemantic, typeContext) : undefined;
            args.push(emitArrayValues(context, restValues, loweredElement?.kind === 'native' ? loweredElement.native : restValues[0]?.type));
        }
        const result = callClosure(context, closure.output, returnType, parameters as { name: string; type: LLVMIRType }[], padArguments(args, parameters as { type: LLVMIRType }[]));
        if (!result)
            return context.pass({ kind: 'const-int', value: 0, type: i32Type });
        return context.pass(convertResult(context, result, (context.getType(expression) ?? returnType) as LLVMIRType));
    }

    /** `super.method(args)`: a direct call of the base class implementation with this object as receiver. */
    private emitSuperMethodCall(expression: Located & CallExpression<any, any>, methodName: string, baseName: string, context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        const thisResult = walker.emit(Object.assign(new ParameterExpression('this'), { loc: expression.loc }) as unknown as LocatedASTNode, context, walker);
        if (!thisResult?.success || !thisResult.output || !isValue(thisResult.output))
            return thisResult ?? context.reportRecoverableError("'super' used outside of a method", expression.loc);
        const definer = definingRegisteredClass(lookupRegisteredClass(baseName), methodName);
        const implementation = definer ? ensureFunctionDeclared(context, `${definer.name}.${methodName}`) : undefined;
        if (!implementation)
            return context.reportRecoverableError(`'super.${methodName}' is not defined on ${baseName}`, expression.loc);

        const args: LLVMIRValue[] = [this.upcastPointer(thisResult.output, implementation.parameters[0]!.type, context)];
        for (let i = 0; i < expression.arguments.length; i++)
        {
            const emitted = walker.emit(expression.arguments[i] as ASTNode as LocatedASTNode, context, walker);
            if (!emitted?.success || !emitted.output || !isValue(emitted.output))
                return emitted ?? context.reportRecoverableError(`Failed to emit super argument ${i}`, expression.loc);
            const parameterType = implementation.parameters[i + 1]?.type;
            if (!parameterType)
                return context.reportRecoverableError(`'super.${methodName}' does not accept argument ${i}`, expression.loc);
            let value = emitted.output;
            if (isSlotType(parameterType) && !isSlotType(value.type))
                value = convertArgument(context, value, parameterType);
            else if (value.type.kind === 'ptr' && parameterType.kind === 'ptr')
                value = this.upcastPointer(value, parameterType, context);
            else if (value.type.kind !== parameterType.kind)
                value = this.coerceIntegerArgument(value, parameterType, context) ?? value;
            args.push(value);
        }
        const returnType = implementation.returnType;
        const result = returnType.kind === 'void' ? undefined : context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'call', ...(result ? { result } : {}),
            func: { kind: 'var', name: implementation.name, type: { kind: 'function', returnType, parameters: implementation.parameters } },
            args, type: returnType,
        });
        if (!result)
            return context.pass({ kind: 'const-int', value: 0, type: i32Type });
        return context.pass(convertResult(context, { kind: 'ssa', name: result, type: returnType }, (context.getType(expression) ?? returnType) as LLVMIRType));
    }

    /** `super(args)`: `Base.constructor(this as Base*, args)`. */
    private emitSuperCall(expression: Located & CallExpression<any, any>, baseName: string, context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        const thisResult = walker.emit(Object.assign(new ParameterExpression('this'), { loc: expression.loc }) as unknown as LocatedASTNode, context, walker);
        if (!thisResult?.success || !thisResult.output || !isValue(thisResult.output))
            return thisResult ?? context.reportRecoverableError("'super' used outside of a constructor", expression.loc);

        const constructorName = `${baseName}.constructor`;
        const constructor = ensureFunctionDeclared(context, constructorName);
        if (!constructor)
        {
            // an abstract / field-only base (`abstract class Expression { loc?: ... }`) has no code to run
            if (lookupRegisteredClass(baseName))
                return context.pass({ kind: 'const-int', value: 0, type: i32Type });
            return context.reportRecoverableError(`Base class '${baseName}' has no constructor to call`, expression.loc);
        }

        const args: LLVMIRValue[] = [this.upcastPointer(thisResult.output, constructor.parameters[0]!.type, context)];
        for (let i = 0; i < expression.arguments.length; i++)
        {
            const argResult = walker.emit(expression.arguments[i] as ASTNode as LocatedASTNode, context, walker);
            if (!argResult?.success || !argResult.output || !isValue(argResult.output))
                return argResult ?? context.reportRecoverableError(`Failed to emit super argument ${i}`, expression.loc);
            const parameterType = constructor.parameters[i + 1]?.type;
            if (!parameterType)
                return context.reportRecoverableError(`'${baseName}' constructor does not accept argument ${i}`, expression.loc);
            let value = argResult.output;
            if (value.type.kind === 'ptr' && parameterType.kind === 'ptr')
                value = this.upcastPointer(value, parameterType, context);
            else if (value.type.kind !== parameterType.kind)
                value = this.coerceIntegerArgument(value, parameterType, context) ?? value;
            args.push(value);
        }
        context.currentBlock!.instructions.push({
            kind: 'call',
            func: { kind: 'var', name: constructorName, type: { kind: 'function', returnType: constructor.returnType, parameters: constructor.parameters } },
            args,
            type: constructor.returnType,
        });
        return context.pass({ kind: 'const-int', value: 0, type: i32Type });
    }

    private coerceIntegerArgument(value: LLVMIRValue, targetType: LLVMIRType, context: LLVMCodeGenContext): LLVMIRValue | undefined
    {
        const isInt = (t: LLVMIRType): boolean => t.kind === 'i1' || /^(?:i|u)(8|16|32|64|128)$/.test(t.kind);
        if (value.kind === 'const-int' && isInt(value.type) && isInt(targetType))
            return { ...value, type: targetType };
        return coerceNumeric(value, targetType, context);
    }
}
