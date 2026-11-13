import type { ClassDeclaration } from '../../../../parser/statements/index.js';
import type { Located } from '../../../../shared/extensions.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { ClassType, Type } from './_types.js';

/** `class A extends B<T>`: the base class name, whatever shape the parser gave the `extends` expression. */
export function baseClassName(classDecl: ClassDeclaration<any>): string | undefined
{
    const base = classDecl.extends as unknown as { name?: unknown; method?: { name?: unknown }; source?: { name?: unknown } } | undefined;
    if (!base)
        return undefined;
    if (typeof base.name === 'string')
        return base.name;
    if (typeof base.method?.name === 'string')
        return base.method.name;
    if (typeof base.source?.name === 'string')
        return base.source.name;
    return undefined;
}

/** Finds the declaration of a class in any parsed module (modules are parsed before any inferType runs). */
export function findClassDeclaration(context: TypeInferenceContext<any>, name: string, modulePath?: string): (Located & ClassDeclaration<any>) | undefined
{
    const modules = modulePath && context.modules.get(modulePath)
        ? [context.modules.get(modulePath)!]
        : [...context.modules.values()];
    for (const module of modules)
    {
        const found = module.output?.program?.statements.find(statement =>
            'statementKind' in statement && statement.statementKind === 'class-declaration'
            && (statement as ClassDeclaration<any>).name === name);
        if (found)
            return found as Located & ClassDeclaration<any>;
    }
    return undefined;
}

/** Resolves a (possibly imported, `typeRef`) type to the class it names. */
export function resolveClassType(context: TypeInferenceContext<any>, type: Type<any> | undefined): ClassType<any> | undefined
{
    if (!type)
        return undefined;
    if (type.kind === 'class')
        return type;
    if (type.kind === 'typeRef')
    {
        if (type.base?.kind === 'class')
            return type.base;
        if (type.modulePath)
        {
            const exported = context.modules.get(type.modulePath)?.output?.exports[type.name!];
            if (exported?.kind === 'class')
                return exported;
        }
        const variable = type.name ? context.lookupVariable(type.name)?.type : undefined;
        if (variable && variable !== type)
            return resolveClassType(context, variable);
    }
    return undefined;
}

/** The class in the chain (starting at `cls`) that declares instance method `name`. */
export function definingClass(context: TypeInferenceContext<any>, cls: ClassType<any> | undefined, name: string): ClassType<any> | undefined
{
    for (let current = cls; current; current = resolveClassType(context, current.superClass))
        if (current.ownMethods?.has(name))
            return current;
    return undefined;
}
