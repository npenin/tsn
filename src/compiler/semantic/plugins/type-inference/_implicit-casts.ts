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

/** an object literal stored into a declared type (a `return`, a typed variable) keeps it: see `insertImplicitCast` */
export function contextualizeObjectLiteral<Kind>(expression: ExpressionLite | undefined, targetType: Type<Kind> | undefined, context: TypeInferenceContext<Kind>): void
{
    if (!expression || !targetType || (expression as { newType?: string }).newType !== '{')
        return;
    const target = resolveTypeReference(targetType, context);
    if (target)
        (expression as { contextualType?: Type<Kind> }).contextualType = target;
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
    if (target && (expression as { newType?: string }).newType === '{')
        (expression as { contextualType?: Type<Kind> }).contextualType = target;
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
