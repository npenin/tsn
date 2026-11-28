import { anyType, ArrayClassType } from './_types.js';
import { declareFromAnyModule } from './_declare.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { UnaryExpression } from '../../../../parser/expressions/unary-expression.js';
import { CallExpression } from '../../../../parser/expressions/call-expression.js';
import { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import type { Located } from '../../../../shared/extensions.js';
import type { TypeInferenceContext } from '../type-inference.js';
import { findCastOperator, isAssignableTo } from './_type-match.js';
import type { Operator, Type, TypeReference } from './_types.js';

export function resolveTypeReference<Kind>(
    type: Type<Kind> | undefined,
    context: TypeInferenceContext<Kind>,
): Type<Kind> | undefined
{
    let resolved = type;
    const seen = new Set<Type<Kind>>();
    while (resolved?.kind === 'typeRef' && !seen.has(resolved))
    {
        seen.add(resolved);
        const reference = resolved as TypeReference<Kind>;
        if (reference.base)
            resolved = reference.base;
        else if (reference.modulePath && reference.name)
        {
            resolved = context.modules.get(reference.modulePath)?.output?.exports[reference.name] as Type<Kind> | undefined;
            if (!resolved)
                break;
        }
        else if (reference.name)
        {
            resolved = context.lookupVariable(reference.name)?.type;
            if (!resolved || resolved === reference)
                break;
        }
        else
            break;

        if (resolved.kind === 'typeRef' && resolved.typeArgs?.length)
            resolved = context.resolveGeneric?.(resolved) ?? resolved;
    }
    return resolved;
}

/**
 * A `Set` / `Map` flowing into an `Iterable<T>` parameter: `Iterable<T>` is an `Array<T>` (arrays, Sets and Maps are native), so the collection is
 * handed over as its `values()` / `entries()` (`x?.values()` when it may be absent).
 */
export function convertToIterable<Kind>(
    expression: ExpressionLite,
    sourceType: Type<Kind> | undefined,
    targetType: Type<Kind> | undefined,
    context: TypeInferenceContext<Kind>,
    infer?: (node: ExpressionLite) => ExpressionLite | undefined,
): ExpressionLite | undefined
{
    const withoutAbsent = (type: Type<Kind> | undefined): Type<Kind> | undefined =>
    {
        if (type?.kind !== 'union')
            return type;
        const present = type.members.filter(member => !(member.kind === 'primitive' && (member.name === 'undefined' || member.name === 'null')));
        return present.length === 1 ? present[0] : type;
    };
    const target = withoutAbsent(targetType);
    if (target?.kind !== 'typeRef' || target.base?.kind !== 'generic' || (target.base as { name?: string }).name !== 'Iterable')
        return undefined;
    return collectionAsArray(expression, sourceType, context, infer);
}

/** `...set` / `...map` in an array literal: the collection as its `values()` / `entries()` (an array) */
export function collectionAsArray<Kind>(
    expression: ExpressionLite,
    sourceType: Type<Kind> | undefined,
    context: TypeInferenceContext<Kind>,
    infer?: (node: ExpressionLite) => ExpressionLite | undefined,
): ExpressionLite | undefined
{
    const withoutAbsent = (type: Type<Kind> | undefined): Type<Kind> | undefined =>
    {
        if (type?.kind !== 'union')
            return type;
        const present = type.members.filter(member => !(member.kind === 'primitive' && (member.name === 'undefined' || member.name === 'null')));
        return present.length === 1 ? present[0] : type;
    };
    const source = withoutAbsent(sourceType);
    const collection = source?.kind === 'class' ? source.name : source?.kind === 'typeRef' ? (source.base?.kind === 'class' ? source.base.name : source.name) : undefined;
    if (collection !== 'Set' && collection !== 'Map')
        return undefined;
    const typeArgs = source?.kind === 'class' ? source.appliedTypeArgs : source?.kind === 'typeRef' ? source.typeArgs : undefined;
    const element: Type<Kind> | undefined = collection === 'Set' ? typeArgs?.[0] : typeArgs?.[0] && typeArgs[1]
        ? { kind: 'tuple', elements: [{ type: typeArgs[0] }, { type: typeArgs[1] }] } as unknown as Type<Kind> : undefined;
    if (!element)
        return undefined;
    const loc = (expression as { loc?: unknown }).loc;
    const absent = withoutAbsent(sourceType) !== sourceType;
    const call = Object.assign(new CallExpression(expression as never, Object.assign(new ConstantExpression(collection === 'Map' ? 'entries' : 'values'), { loc }) as never, [], absent), { loc });
    // fully inferred when the caller can (the node is then like one the parser wrote); typed by hand otherwise
    const inferred = infer?.(call as unknown as ExpressionLite);
    if (inferred)
        return inferred;
    context.setType(call as unknown as ExpressionLite, { kind: 'typeRef', name: 'Array', typeArgs: [element] } as unknown as Type<Kind>);
    return call as unknown as ExpressionLite;
}

/** the declared type of property `name` in an object type, a union or intersection of them, or a reference to one */
function declaredPropertyOf<Kind>(type: Type<Kind> | undefined, name: string, context: TypeInferenceContext<Kind>, depth = 0): Type<Kind> | undefined
{
    let resolved = resolveTypeReference(type, context);
    // a member of a union that this module never imported (`ImplicitOperator` inside `Operator`): the module that declares it
    if (resolved?.kind === 'typeRef' && !resolved.base && resolved.name && !resolved.modulePath)
        resolved = declareFromAnyModule(context as never, resolved.name) as Type<Kind> | undefined ?? resolved;
    if (!resolved || depth > 14)
        return undefined;
    switch (resolved.kind)
    {
        case 'object':
            return resolved.properties.get(name)?.type ?? undefined;
        case 'generic':
            return declaredPropertyOf(resolved.base, name, context, depth + 1);
        case 'intersection':
        case 'union':
            for (const member of resolved.members)
            {
                const found = declaredPropertyOf(member, name, context, depth + 1);
                if (found)
                    return found;
            }
            return undefined;
        default:
            return undefined;
    }
}

/** `any` / `unknown` */
function isDynamic(type: Type<any>): boolean
{
    return type.kind === 'primitive' && (type.name === 'any' || type.name === 'unknown');
}

/** the element type of an array type */
function declaredElementOf<Kind>(type: Type<Kind> | undefined, context: TypeInferenceContext<Kind>): Type<Kind> | undefined
{
    if (type?.kind === 'typeRef' && type.typeArgs?.length === 1 && (type.name === 'Array' || type.name?.endsWith('[]') || type.base?.kind === 'class' && type.base.name === 'Array'))
        return type.typeArgs[0];
    const resolved = resolveTypeReference(type, context);
    if (resolved?.kind === 'class' && resolved.name === 'Array' && resolved.appliedTypeArgs?.length === 1)
        return resolved.appliedTypeArgs[0];
    return undefined;
}

/**
 * An object literal stored into a declared type (a `return`, a typed variable, an element of a typed array) keeps it: its properties are
 * stored the way that type declares them (a union is a tagged box). Literals nested in it get the declared types of their properties.
 */
export function contextualizeObjectLiteral<Kind>(expression: ExpressionLite | undefined, targetType: Type<Kind> | undefined, context: TypeInferenceContext<Kind>, depth = 0): void
{
    if (!expression || !targetType || depth > 4)
        return;
    // `{ .. } as unknown as T`: the outermost cast names what the literal is stored as
    const cast = expression as { type?: string; operator?: string; left?: ExpressionLite };
    if (cast.type === 'binary' && (cast.operator === 'as' || cast.operator === 'satisfies') && cast.left)
    {
        contextualizeObjectLiteral(cast.left, targetType, context, depth + 1);
        return;
    }
    const literal = expression as { newType?: string; init?: { member?: { name?: unknown; value?: unknown }; source?: ExpressionLite }[]; contextualType?: Type<Kind> };
    if (literal.newType === '{')
    {
        const target = resolveTypeReference(targetType, context);
        if (!target)
            return;
        literal.contextualType = target;
        const declaredTypes = new Map<string, Type<Kind>>();
        (literal as { declaredPropertyTypes?: Map<string, Type<Kind>> }).declaredPropertyTypes = declaredTypes;
        for (const entry of literal.init ?? [])
        {
            const key = typeof entry.member?.name === 'string' ? entry.member.name : typeof entry.member?.value === 'string' ? entry.member.value : undefined;
            if (key === undefined)
                continue;
            let declaredProperty = declaredPropertyOf(target, key, context);
            // an alias named in the declaring module only (`tokenType: TokenTypes`): the backend cannot look it up, so it is expanded here
            if (declaredProperty?.kind === 'typeRef' && !declaredProperty.base && declaredProperty.name && !declaredProperty.typeArgs?.length && !declaredProperty.modulePath)
            {
                const expanded = context.lookupVariable(declaredProperty.name)?.type ?? declareFromAnyModule(context as never, declaredProperty.name);
                if (expanded && (expanded.kind === 'union' || expanded.kind === 'literal' || expanded.kind === 'primitive'))
                    declaredProperty = expanded as Type<Kind>;
            }
            // an array held by an `any` object holds boxes: its readers only know the tags
            if (!declaredProperty && isDynamic(target) && (entry.source as { newType?: string } | undefined)?.newType === '[')
                declaredProperty = { kind: 'typeRef', name: 'Array', base: ArrayClassType, typeArgs: [anyType] } as unknown as Type<Kind>;
            if (declaredProperty)
                declaredTypes.set(key, declaredProperty);
            contextualizeObjectLiteral(entry.source, declaredProperty, context, depth + 1);
        }
    }
    else if (literal.newType === '[')
    {
        // `const a: any = [1, 2]` holds boxes like an `any[]` does (the literal is marked, its emitter boxes the elements)
        const element = isDynamic(targetType) ? anyType as unknown as Type<Kind> : declaredElementOf(targetType, context);
        if (element && isDynamic(element))
            (literal as { boxedElements?: boolean }).boxedElements = true;
        if (element)
            for (const entry of literal.init ?? [])
                contextualizeObjectLiteral(entry.source, element, context, depth + 1);
    }
}

export function insertImplicitCast<Kind>(
    expression: ExpressionLite,
    sourceType: Type<Kind> | undefined,
    targetType: Type<Kind> | undefined,
    context: TypeInferenceContext<Kind>,
): ExpressionLite
{
    const iterable = convertToIterable(expression, sourceType, targetType, context);
    if (iterable)
        return iterable;
    const source = resolveTypeReference(sourceType, context);
    const target = resolveTypeReference(targetType, context);
    // an object literal flowing into a declared type keeps it: its properties are stored the way that type declares them (a union is a tagged box)
    if (target && ((expression as { newType?: string }).newType === '{' || (expression as { newType?: string }).newType === '['))
        contextualizeObjectLiteral(expression, targetType, context);
    if (!source || !target || isAssignableTo(source, target))
        return expression;

    const operator = findCastOperator(source, target);
    if (!operator)
        return expression;

    const specializedOperator = context.resolveGeneric?.(operator, expression) ?? operator;
    const castExpression = new UnaryExpression(expression, '<>') as Located & UnaryExpression & {
        overloads?: Operator<Kind, ExpressionLite>[];
    };
    castExpression.loc = (expression as Located).loc;
    castExpression.overloads = [specializedOperator];
    context.setType(castExpression, specializedOperator.returnType);
    return castExpression;
}
