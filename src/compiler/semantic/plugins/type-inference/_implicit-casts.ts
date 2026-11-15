import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { UnaryExpression } from '../../../../parser/expressions/unary-expression.js';
import type { Located } from '../../../../shared/extensions.js';
import type { TypeInferenceContext } from '../type-inference.js';
import { findCastOperator, isAssignableTo } from './_type-match.js';
import type { Operator, Type, TypeReference } from './_types.js';

function resolveTypeReference<Kind>(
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

export function insertImplicitCast<Kind>(
    expression: ExpressionLite,
    sourceType: Type<Kind> | undefined,
    targetType: Type<Kind> | undefined,
    context: TypeInferenceContext<Kind>,
): ExpressionLite
{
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
