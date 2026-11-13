import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import { i32Type, isLLVMType, typeToLLVM, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';

type InferenceNode = ExpressionLite | Statement;

function canConvertToLLVM(type: Type<LLVMIRType>, seen = new Set<object>()): boolean
{
    if (seen.has(type))
        return true;
    seen.add(type);

    switch (type.kind)
    {
        case 'native':
            return isLLVMType(type.native);
        case 'literal':
            return type.parent.kind === 'primitive'
                || type.parent.kind === 'native' && isLLVMType(type.parent.native);
        case 'primitive':
        case 'object':
        case 'class':
        case 'enum':
        case 'predicate':
            return true;
        case 'function':
            return type.parameters.every(parameter => canConvertToLLVM(parameter.type, seen))
                && canConvertToLLVM(type.returnType, seen);
        default:
            return false;
    }
}

export function getInferredLLVMType(
    context: LLVMTypeInferenceContext,
    expression: InferenceNode
): Type<LLVMIRType> | undefined
{
    const llvmType = context.getType(expression);
    if (llvmType)
        return llvmType;

    const semanticContext = context.executedPhases.inferType as TypeInferenceContext<LLVMIRType> | undefined;
    const semanticType = semanticContext?.getType(expression);
    return semanticType ? lowerSemanticType(semanticType, context) : undefined;
}

// A bare `typeRef` coming from another module's signature may name a class this module never imported.
function exportedByName(context: LLVMTypeInferenceContext, name: string): Type<LLVMIRType> | undefined
{
    for (const module of context.modules.values())
    {
        const exported = module.output?.exports[name];
        if (exported?.kind === 'class')
            return exported;
    }
    return undefined;
}

export function lowerSemanticType(
    type: Type<LLVMIRType> | undefined,
    context?: LLVMTypeInferenceContext
): Type<LLVMIRType> | undefined
{
    if (!type)
        return undefined;

    let resolvedType = type;
    const seen = new Set<Type<LLVMIRType>>();
    while (resolvedType.kind === 'typeRef' && !seen.has(resolvedType))
    {
        seen.add(resolvedType);
        if (resolvedType.base)
            resolvedType = resolvedType.base;
        else if (context && resolvedType.modulePath && resolvedType.name
            && context.modules.get(resolvedType.modulePath)?.output?.exports[resolvedType.name])
            resolvedType = context.modules.get(resolvedType.modulePath)!.output!.exports[resolvedType.name]!;
        else if (context && resolvedType.name)
            resolvedType = getActiveSemanticVariableType(context, resolvedType.name)
                ?? getActiveSemanticVariableType(context, `#${resolvedType.name}`)
                ?? exportedByName(context, resolvedType.name)
                ?? resolvedType;
        else
            break;
    }

    if (!canConvertToLLVM(resolvedType))
        return undefined;

    // The built-in `String` class (what the `string` annotation resolves to) is backed by the ECMAScriptString runtime class.
    if (resolvedType.kind === 'class' && resolvedType.name === 'String')
        return { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: 'class.ECMAScriptString', fields: new Map() } } };

    if (resolvedType.kind === 'class')
        return { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: `class.${resolvedType.name}`, fields: new Map() } } };

    // native types with a fixed member layout (e.g. `native class`) are passed around by pointer to their struct
    if (resolvedType.kind === 'native' && resolvedType.native.kind === 'struct')
        return { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: resolvedType.native.name, fields: new Map() } } };

    // At runtime a `string` value is an ECMAScriptString object (see string-emit.ts / ecmascript-base/string.ts).
    if (resolvedType.kind === 'primitive' && resolvedType.name === 'string')
        return { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: 'class.ECMAScriptString', fields: new Map() } } };

    return { kind: 'native', native: typeToLLVM(resolvedType) };
}

export function registerSemanticIndexType(
    context: LLVMTypeInferenceContext,
    type: Type<LLVMIRType> | undefined
): void
{
    if (type?.kind !== 'typeRef' || !type.typeArgs?.[0])
        return;

    let baseType = type.base;
    const seen = new Set<Type<LLVMIRType>>();
    while (baseType?.kind === 'typeRef' && baseType.base && !seen.has(baseType))
    {
        seen.add(baseType);
        baseType = baseType.base;
    }

    if (baseType?.kind !== 'class' || baseType.instanceType.kind !== 'object')
        return;

    const elementType = lowerSemanticType(type.typeArgs[0], context);
    if (!elementType)
        return;

    const names = new Set([type.name, baseType.name].filter((name): name is string => typeof name === 'string'));
    for (const name of names)
    {
        context.currentScope.types.set(name, {
            name,
            type: {
                kind: 'object',
                properties: new Map(),
                callSignatures: [],
                indexSignature: {
                    keyType: { kind: 'native', native: i32Type },
                    valueType: elementType,
                },
            },
        });
    }
}

export function getSemanticType(
    context: LLVMTypeInferenceContext,
    expression: InferenceNode
): Type<LLVMIRType> | undefined
{
    const semanticContext = context.executedPhases.inferType as TypeInferenceContext<LLVMIRType> | undefined;
    return semanticContext?.getType(expression);
}

export function getSemanticVariableType(
    context: LLVMTypeInferenceContext,
    scopeNode: LocatedASTNode,
    name: string
): Type<LLVMIRType> | undefined
{
    const semanticContext = context.executedPhases.inferType as TypeInferenceContext<LLVMIRType> | undefined;
    const semanticType = semanticContext?.scopeMap.get(scopeNode)?.variables.get(name)?.type;
    return semanticType ? lowerSemanticType(semanticType, context) : undefined;
}

export function getActiveSemanticVariableType(
    context: LLVMTypeInferenceContext,
    name: string
): Type<LLVMIRType> | undefined
{
    const semanticContext = context.executedPhases.inferType as TypeInferenceContext<LLVMIRType> | undefined;
    for (let i = context.scopeStack.length - 1; i >= 0; i--)
    {
        const activeScope = context.scopeStack[i]!;
        const activeScopeOwner = Array.from(context.scopeMap).find(([, scope]) => scope === activeScope)?.[0];
        const type = activeScopeOwner
            ? semanticContext?.scopeMap.get(activeScopeOwner)?.variables.get(name)?.type
            : undefined;
        if (type)
            return type;
    }
    return undefined;
}

/**
 * Follows `typeRef`s to the type they name: an embedded `base`, or the export
 * of the module given by `modulePath` (e.g. an imported class such as `Math`).
 */
export function resolveTypeReference(
    context: LLVMTypeInferenceContext,
    type: Type<LLVMIRType> | undefined
): Type<LLVMIRType> | undefined
{
    const seen = new Set<Type<LLVMIRType>>();
    while (type?.kind === 'typeRef' && !seen.has(type))
    {
        seen.add(type);
        if (type.base)
            type = type.base;
        else if (type.modulePath && type.name)
            type = context.modules.get(type.modulePath)?.output?.exports[type.name] ?? type;
        else
            break;
    }
    return type;
}
