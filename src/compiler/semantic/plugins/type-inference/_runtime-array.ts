import { arrayClassName } from '../../../runtime-classes.js';
import { forgetSpecializations } from './_type-match.js';
import { ArrayClassType, type ClassType } from './_types.js';

/**
 * The array methods are written in the language (the configured array class, `ecmascript-array.tsn`): when that class is
 * declared, the methods the built-in `Array` type does not describe itself are adopted from it, so `list.splice(...)`
 * type checks and compiles as a call on the runtime class.
 */
export function adoptRuntimeArrayMembers(declared: ClassType<any>): void
{
    if (declared.name !== arrayClassName() || declared.instanceType.kind !== 'object')
        return;
    for (const [key, descriptor] of declared.instanceType.properties)
    {
        const name = String(key);
        if (descriptor.type.kind !== 'function' || ArrayClassType.instanceType.properties.has(name) || name === 'constructor')
            continue;
        ArrayClassType.instanceType.properties.set(name, descriptor);
    }
    forgetSpecializations(ArrayClassType as ClassType<any>);
}

