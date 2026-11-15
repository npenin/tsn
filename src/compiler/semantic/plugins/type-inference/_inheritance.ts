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


/**
 * Classes by name, recorded when their declaration is inferred. Later phases (emit) run after the
 * inference scopes are gone, so they look classes up here. Names are not module-qualified: the last class
 * inferred under a name wins (same limitation as the rest of the emit-time class lookups).
 */
const classRegistry = new Map<string, ClassType<any>>();

const classModules = new Map<string, string>();

export function registerClassType(type: ClassType<any>, modulePath?: string): void
{
    classRegistry.set(type.name, type);
    if (modulePath)
        classModules.set(type.name, modulePath);
}

/** the source file that declares class `name` (emit-time code uses it to compile the module on demand) */
export function classModulePath(name: string): string | undefined
{
    return classModules.get(name);
}

export function lookupRegisteredClass(name: string): ClassType<any> | undefined
{
    return classRegistry.get(name);
}

/** `definingClass` for emit time (no inference context): follows `superClass` through the registry. */
export function definingRegisteredClass(cls: ClassType<any> | undefined, name: string): ClassType<any> | undefined
{
    for (let current = cls; current; )
    {
        if (current.ownMethods?.has(name))
            return current;
        const base = current.superClass;
        current = base?.kind === 'class' ? base : base?.name ? lookupRegisteredClass(base.name) : undefined;
    }
    return undefined;
}


/**
 * Names of every type parameter declared so far (`class Box<T>`, `function id<T>`, `method<U>`).
 * Generics are erased in the backend: an unresolved reference to one of these names lowers to a
 * pointer-sized slot (`i8*`), and values are converted to/from it where they cross a generic boundary.
 */
const typeParamNames = new Set<string>();

export function registerTypeParams(params: readonly { name?: unknown }[] | undefined): void
{
    for (const param of params ?? [])
        if (typeof param.name === 'string')
            typeParamNames.add(param.name);
}

export function isTypeParamName(name: string | undefined): boolean
{
    return name !== undefined && typeParamNames.has(name);
}

/** LLVM struct a class instance points to: native classes have their own layout, plain classes are `JSObject`s. */
export function classStructName(name: string): string
{
    return lookupRegisteredClass(name)?.native === false ? 'class.JSObject' : `class.${name}`;
}


/**
 * `type Alias = Foo<number>` (and interfaces): the emit phase no longer has the inference scopes, so what a bare name stands for is also kept here,
 * by name (same caveat as the class registry).
 */
const registeredAliases = new Map<string, Type<any>>();

export function registerTypeAliasType(name: string, type: Type<any>): void
{
    registeredAliases.set(name, type);
}

export function lookupRegisteredAlias(name: string): Type<any> | undefined
{
    return registeredAliases.get(name);
}
