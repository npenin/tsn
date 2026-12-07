/**
 * What of a generic class does not depend on a type parameter is compiled once: those members move to a plain base class
 * (`Box$shared`), and the template, cloned per type arguments, extends it. Inheritance keeps the shared fields first in every
 * clone, so the shared methods find them at the same place.
 *
 * A member depends on a type parameter when it names one (anywhere, body included), names its own class, uses `this` otherwise than
 * to reach a member, or reaches a member that depends on one.
 */
import { CallExpression } from '../../../../parser/expressions/call-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import { isObject, some, type Node } from './_monomorphize.js';

const isIdentifier = (value: unknown, name: string): boolean => isObject(value) && value.type === ExpressionType.ParameterExpression && value.name === name;

/** whether `member` depends on a type parameter by itself, and the members of `this` it reaches */
function usesOf(member: Node, params: Set<string>, className: string): { dependent: boolean; reached: string[] }
{
    const reached: string[] = [];
    const accountedFor = new Set<unknown>();
    const dependent = some(member, node =>
    {
        if (isIdentifier(node.source, 'this'))
        {
            const target = (isObject(node.member) ? node.member : node.method) as Node | undefined;
            const name = target?.value ?? target?.name;
            if (typeof name === 'string')
            {
                reached.push(name);
                accountedFor.add(node.source);
            }
        }
        if ((node.kind === 'typeRef' || node.kind === 'typeParam') && (params.has(node.name as string) || node.name === className))
            return true;
        // (a parent is visited before its children: a `this` reaching a member is accounted for by now)
        return isIdentifier(node, className) || isIdentifier(node, 'super') || isIdentifier(node, 'this') && !accountedFor.has(node);
    });
    return { dependent, reached };
}

/**
 * The shared base class of the generic class `declaration`, which is changed to extend it and keep the rest; `undefined` when
 * there is no code to share.
 */
export function splitTemplate(declaration: Node): Node | undefined
{
    const className = declaration.name as string;
    if (declaration.extends || (declaration.implements as unknown[] | undefined)?.length)
        return undefined;
    const params = new Set((declaration.types as { name: string }[]).map(param => param.name));
    const properties = (declaration.properties ?? []) as Node[];
    const methods = (declaration.methods ?? []) as Node[];
    const accessors = (declaration.accessors ?? []) as Node[];
    const members = [...properties, ...methods, ...accessors];

    const dependent = new Set<string>();
    const reaches = new Map<Node, string[]>();
    for (const member of members)
    {
        const uses = usesOf(member, params, className);
        reaches.set(member, uses.reached);
        // (a generic method of its own is specialized per call: it stays with the template)
        if (uses.dependent || (member.generic as unknown[] | undefined)?.length)
            dependent.add(member.name as string);
    }
    // (a name that is no member written in the class, such as a constructor's parameter property, stays with the template)
    const declared = new Set(members.map(member => member.name as string));
    let changed = true;
    while (changed)
    {
        changed = false;
        for (const member of members)
            if (!dependent.has(member.name as string) && reaches.get(member)!.some(name => dependent.has(name) || !declared.has(name)))
            {
                dependent.add(member.name as string);
                changed = true;
            }
    }

    const shared = (list: Node[]): Node[] => list.filter(member => !dependent.has(member.name as string));
    const own = (list: Node[]): Node[] => list.filter(member => dependent.has(member.name as string));
    if (!shared(methods).some(method => !method.static) && !shared(accessors).length)
        return undefined;
    // static members are reached through the class name, which has to stay the template's
    if (members.some(member => member.static))
        return undefined;

    const baseName = `${className}$shared`;
    const base: Node = Object.assign(Object.create(Object.getPrototypeOf(declaration)), declaration, {
        name: baseName,
        types: undefined,
        properties: shared(properties),
        methods: shared(methods),
        accessors: shared(accessors),
        // (set even when there is none: reading a missing `constructor` finds `Object`)
        constructor: undefined,
        extendedByTemplate: true,
    });

    const loc = declaration.loc;
    declaration.extends = Object.assign(new ParameterExpression(baseName), { loc });
    declaration.properties = own(properties);
    declaration.methods = own(methods);
    declaration.accessors = own(accessors);
    // a constructor that was written calls the base's, for its field initializers (one that is not written is forwarded)
    // (without a constructor of its own, `declaration.constructor` is at most `Object`, which has no body)
    const written = declaration.constructor as unknown as Node | undefined;
    const body = written?.body as Node | undefined;
    if (body && shared(properties).some(property => property.initializer))
    {
        const call = Object.assign(new CallExpression(null as never, Object.assign(new ParameterExpression('super'), { loc }) as never, [], false), { loc });
        (body.statements as unknown[]).unshift({ statementKind: 'expression', expression: call, loc });
    }
    return base;
}
