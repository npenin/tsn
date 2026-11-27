import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Type } from './_types.js';

type TypeStore = { getType(node: ExpressionLite): Type<any> | undefined; setType(node: ExpressionLite, type: Type<any>): void };

/**
 * `const cache: Map<string, T> = new Map()` / `this.cache = new Map()`: a `new` without type arguments takes them from the
 * declared type it is stored into (the representation of the instance depends on them: a `Map` keyed by strings compares keys by content).
 */
export function adoptDeclaredTypeArguments(context: TypeStore, value: ExpressionLite | undefined, declared: Type<any> | undefined): void
{
    if (!value || declared?.kind !== 'typeRef' || !declared.typeArgs?.length || (value as { type?: string }).type !== 'instantiate')
        return;
    const own = context.getType(value);
    // `new Map()`: the generic class itself (no arguments applied)
    if (own?.kind === 'class')
    {
        const declaredClass = declared.base?.kind === 'class' ? declared.base : undefined;
        if (declaredClass && (declaredClass === own || declaredClass.name === own.name) && !own.appliedTypeArgs?.length)
            context.setType(value, declared);
        return;
    }
    if (own?.kind !== 'typeRef')
        return;
    // (the declared reference may carry a mangled name such as `~Map<string, T>`: the class it refers to decides)
    const sameClass = own.name === declared.name || !!own.base && own.base === declared.base || !!declared.name && declared.name.replace(/^~/, '').startsWith((own.name ?? '') + '<');
    if (!sameClass)
        return;
    const open = !own.typeArgs?.length || own.typeArgs.every(argument => argument.kind === 'primitive' && argument.name === 'any');
    if (open)
        context.setType(value, declared);
}
