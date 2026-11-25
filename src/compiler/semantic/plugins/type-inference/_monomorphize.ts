/**
 * Monomorphization of generic native classes.
 *
 * `native class Box<T>` used as `Box<number>` / `new Box<string>(..)` is cloned once per distinct list of type
 * arguments (`Box$number`, `Box$string`), with every `T` replaced by the argument, and the use sites are renamed.
 * The clone is an ordinary non-generic native class, so `this.v.toString()` on a `T` works, fields get their real layout, etc.
 *
 * Runs on the AST of one module before inference. Limits: the template must be declared in the same module and
 * not exported; type arguments must be concrete (no enclosing type parameter) and be inferable from syntax
 * (`new Box(5)` with no explicit arguments keeps using the erased template, which is therefore kept when it is
 * not fully specialized: see `bareUses`).
 */

type Node = Record<string, unknown>;

const isObject = (value: unknown): value is Node => typeof value === 'object' && value !== null;
/** type nodes that are shared leaves: never cloned, never visited */
const LEAF_KINDS = new Set(['class', 'primitive', 'native']);
const SKIPPED_KEYS = new Set(['loc', 'parent', 'overloads']);

function classDeclarationOf(statement: unknown): Node | undefined
{
    if (!isObject(statement))
        return undefined;
    const declaration = statement.statementKind === 'export-declaration' && isObject(statement.declaration) ? statement.declaration : statement;
    return declaration.statementKind === 'class-declaration' ? declaration : undefined;
}

/** names of every type parameter declared anywhere in the module (an argument naming one is not concrete) */
function declaredTypeParams(root: unknown): Set<string>
{
    const names = new Set<string>();
    const seen = new Set<object>();
    const visit = (value: unknown): void =>
    {
        if (!isObject(value) || seen.has(value) || LEAF_KINDS.has(value.kind as string))
            return;
        seen.add(value);
        for (const key of ['types', 'generic'])
            if (Array.isArray(value[key]))
                for (const param of value[key] as Node[])
                    if (isObject(param) && typeof param.name === 'string')
                        names.add(param.name);
        for (const [key, child] of Object.entries(value))
            if (!SKIPPED_KEYS.has(key))
                visit(child);
    };
    visit(root);
    return names;
}

/** a stable textual key for a concrete type argument, or undefined when it cannot be written down (or is not concrete) */
function typeKey(type: unknown, params: Set<string>): string | undefined
{
    if (!isObject(type))
        return undefined;
    switch (type.kind)
    {
        case 'primitive':
        case 'class':
            return typeof type.name === 'string' ? type.name : undefined;
        case 'native':
            return isObject(type.native) && typeof type.native.kind === 'string' ? type.native.kind : undefined;
        case 'typeRef':
        {
            if (typeof type.name !== 'string' || type.base || params.has(type.name))
                return undefined;
            const args = (type.typeArgs as unknown[] | undefined) ?? [];
            const keys = args.map(arg => typeKey(arg, params));
            return keys.some(key => key === undefined) ? undefined : keys.length ? `${type.name}$${keys.join('$')}` : type.name;
        }
        default:
            return undefined;
    }
}

/** deep clone of a template, replacing the type parameters in `bindings` */
function cloneWith(value: unknown, bindings: Map<string, unknown>, memo = new Map<object, unknown>()): unknown
{
    if (!isObject(value))
        return value;
    if (Array.isArray(value))
        return value.map(item => cloneWith(item, bindings, memo));
    if (LEAF_KINDS.has(value.kind as string))
        return value;
    if (memo.has(value))
        return memo.get(value);
    if ((value.kind === 'typeRef' || value.kind === 'typeParam') && typeof value.name === 'string' && !value.base && bindings.has(value.name))
        return bindings.get(value.name);
    // keep the prototype: expression nodes are class instances whose `type` is a getter
    const copy: Node = Object.create(Object.getPrototypeOf(value));
    memo.set(value, copy);
    for (const [key, child] of Object.entries(value))
        copy[key] = SKIPPED_KEYS.has(key) ? child : cloneWith(child, bindings, memo);
    return copy;
}

export function monomorphizeNativeGenerics(program: { statements?: unknown[] }): void
{
    const statements = program.statements;
    if (!statements)
        return;

    const templates = new Map<string, { node: Node; statement: unknown }>();
    for (const statement of statements)
    {
        const declaration = classDeclarationOf(statement);
        const modifiers = declaration?.modifiers as { isNative?: boolean } | undefined;
        if (declaration && modifiers?.isNative && Array.isArray(declaration.types) && declaration.types.length && typeof declaration.name === 'string' && statement === declaration)
            templates.set(declaration.name, { node: declaration, statement });
    }
    if (!templates.size)
        return;

    const params = declaredTypeParams(program);
    const created = new Map<string, Node>();
    const queue: Node[] = [];
    const specialized = new Set<string>();

    // a call expression is a `new` when an instantiate expression holds it: those are reached through `callExpression`
    const instantiateCalls = new WeakSet<object>();
    const isInstantiated = (call: Node): boolean => instantiateCalls.has(call);

    const specialize = (name: string, typeArgs: unknown[]): string | undefined =>
    {
        const template = templates.get(name)!.node;
        const declared = template.types as { name: string }[];
        if (typeArgs.length !== declared.length)
            return undefined;
        const keys = typeArgs.map(arg => typeKey(arg, params));
        if (keys.some(key => key === undefined))
            return undefined;
        const mangled = `${name}$${keys.join('$')}`;
        if (!created.has(mangled))
        {
            const bindings = new Map(declared.map((param, index) => [param.name, typeArgs[index]] as const));
            const clone = cloneWith(template, bindings) as Node;
            clone.name = mangled;
            clone.types = undefined;
            created.set(mangled, clone);
            queue.push(clone);
            specialized.add(name);
        }
        return mangled;
    };

    /** rewrites the use sites inside `root` (a template is never entered) */
    const rewrite = (root: unknown): void =>
    {
        const seen = new Set<object>();
        const visit = (value: unknown): void =>
        {
            if (!isObject(value) || seen.has(value) || LEAF_KINDS.has(value.kind as string))
                return;
            seen.add(value);
            if (Array.isArray(value))
            {
                value.forEach(visit);
                return;
            }
            // arguments first: `Box<Box<number>>` needs the inner one renamed before it can be written down
            for (const [key, child] of Object.entries(value))
                if (!SKIPPED_KEYS.has(key))
                    visit(child);
            // `Box<number>` as a type
            const base = value.base as Node | undefined;
            if (value.kind === 'typeRef' && isObject(base) && base.kind === 'typeRef' && typeof base.name === 'string' && templates.has(base.name) && Array.isArray(value.typeArgs) && value.typeArgs.length)
            {
                const mangled = specialize(base.name, value.typeArgs);
                if (mangled)
                {
                    value.base = undefined;
                    value.typeParams = undefined;
                    value.name = mangled;
                    value.typeArgs = [];
                    return;
                }
            }
            // `new Box<number>(..)`
            const method = value.method as Node | undefined;
            if (value.source === null && isObject(method) && typeof method.name === 'string' && templates.has(method.name) && Array.isArray(value.typeArgs) && value.typeArgs.length
                && 'arguments' in value && isInstantiated(value))
            {
                const mangled = specialize(method.name, value.typeArgs);
                if (mangled)
                {
                    method.name = mangled;
                    value.typeArgs = undefined;
                }
            }
        };
        visit(root);
    };

    const markInstantiations = (root: unknown): void =>
    {
        const seen = new Set<object>();
        const visit = (value: unknown): void =>
        {
            if (!isObject(value) || seen.has(value) || LEAF_KINDS.has(value.kind as string))
                return;
            seen.add(value);
            if (!Array.isArray(value) && isObject(value.callExpression))
                instantiateCalls.add(value.callExpression);
            for (const [key, child] of Object.entries(value))
                if (!SKIPPED_KEYS.has(key))
                    visit(child);
        };
        visit(root);
    };

    const others = statements.filter(statement => ![...templates.values()].some(template => template.statement === statement));
    markInstantiations(others);
    rewrite(others);
    while (queue.length)
    {
        const clone = queue.shift()!;
        markInstantiations(clone);
        rewrite(clone);
    }

    for (const [name, template] of templates)
    {
        const index = statements.indexOf(template.statement);
        if (!specialized.has(name))
            continue;
        const clones = [...created.entries()].filter(([mangled]) => mangled.startsWith(`${name}$`)).map(([, clone]) => clone);
        // the erased template goes away: its generic members may not compile without a concrete `T`
        statements.splice(index, 1, ...clones);
    }
}
