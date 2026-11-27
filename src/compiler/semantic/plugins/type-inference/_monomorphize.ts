/**
 * Monomorphization of generic native classes, and of the generic functions / methods that cannot be erased.
 *
 * `native class Box<T>` used as `Box<number>` / `new Box<string>(..)` is cloned once per distinct list of type
 * arguments (`Box$number`, `Box$string`), with every `T` replaced by the argument, and the use sites are renamed.
 * The clone is an ordinary non-generic native class, so `this.v.toString()` on a `T` works, fields get their real layout, etc.
 *
 * A generic function, or a generic method of a native class, is a template too when erasing its type parameters
 * would break it: a parameter is a callback over them (`f: () => T` returns a raw pointer, not a boxed value), or it
 * names a generic native class of them (`new Box<R>(..)`). It is cloned per list of type arguments at its call sites,
 * during inference, where inferred arguments are known (see `_generic-calls.ts`). A method becomes a free function
 * whose first parameter is `this` (static dispatch: an overridden method is left alone).
 *
 * Runs on the AST of one module before inference. Limits: templates must be declared in the same module and
 * not exported; a template function / method needs a written return type; a generic function used as a value is
 * left erased. Class type arguments must be concrete and, for `new Box(5)` with no explicit arguments, the erased
 * template is used (kept when it is not fully specialized), except for classes with template methods.
 */

import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { baseClassName } from './_inheritance.js';
import { formatType } from './_type-match.js';

export type Node = Record<string, unknown>;

export const isObject = (value: unknown): value is Node => typeof value === 'object' && value !== null;
/** type nodes that are shared leaves: never cloned, never visited */
const LEAF_KINDS = new Set(['class', 'primitive', 'native']);
const SKIPPED_KEYS = new Set(['loc', 'parent', 'overloads']);
/** past this many clones of one template, it is taken to instantiate itself forever (`f<T>` calling `f<Box<T>>`) */
const MAX_CLONES = 64;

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
            if (typeof type.name !== 'string' || type.base || params.has(type.name) || /\$(box|obj)$/.test(type.name))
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
export function cloneWith(value: unknown, bindings: Map<string, unknown>, memo = new Map<object, unknown>()): unknown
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

/** calls `found` on every node under `root` until it returns true */
function some(root: unknown, found: (node: Node) => boolean): boolean
{
    const seen = new Set<object>();
    const visit = (value: unknown): boolean =>
    {
        if (!isObject(value) || seen.has(value) || LEAF_KINDS.has(value.kind as string))
            return false;
        seen.add(value);
        if (!Array.isArray(value) && found(value))
            return true;
        return Object.entries(value).some(([key, child]) => !SKIPPED_KEYS.has(key) && visit(child));
    };
    return visit(root);
}

function namesAny(root: unknown, names: Set<string>): boolean
{
    return some(root, node => (node.kind === 'typeRef' || node.kind === 'typeParam') && names.has(node.name as string));
}

/** whether erasing the type parameters of this generic function / method would break it (see the file comment) */
function needsMonomorphization(declaration: Node, classTemplates: Map<string, unknown>): boolean
{
    const generic = declaration.generic as { name: string }[] | undefined;
    if (!generic?.length || !declaration.returnType || !declaration.body)
        return false;
    const names = new Set(generic.map(param => param.name));
    const parameters = (declaration.parameters ?? []) as Node[];
    if (parameters.some(parameter => some(parameter.declaredType, node => node.kind === 'function' && namesAny(node, names))))
        return true;
    return some([parameters, declaration.returnType, declaration.body], node =>
    {
        // `Box<R>` as a type, `new Box<R>(..)`
        const base = node.base as Node | undefined;
        const method = node.method as Node | undefined;
        const name = node.kind === 'typeRef' ? base?.name : method?.name;
        return typeof name === 'string' && classTemplates.has(name) && namesAny(node.typeArgs, names);
    });
}

/** the names listed by `export { a, b }` statements */
function listedExports(statements: unknown[]): Set<string>
{
    return new Set(statements.flatMap(statement => isObject(statement) && statement.statementKind === 'export-declaration'
        ? ((statement.exports ?? []) as { name: string }[]).map(specifier => specifier.name) : []));
}

function functionDeclarationOf(statement: unknown): Node | undefined
{
    if (!isObject(statement))
        return undefined;
    // a plain `function f() {}` statement is parsed as an expression statement holding the declaration
    const declaration = statement.statementKind === 'expression' && isObject(statement.expression) ? statement.expression : statement;
    return declaration.type === 'function-declaration' && typeof declaration.name === 'string' ? declaration : undefined;
}

/** whether `name` is used otherwise than as the callee of a call (a function value cannot be specialized) */
function usedAsValue(root: unknown, name: string): boolean
{
    const callees = new Set<unknown>();
    some(root, node =>
    {
        if (!node.source && isObject(node.method) && 'arguments' in node)
            callees.add(node.method);
        return false;
    });
    return some(root, node => node.type === ExpressionType.ParameterExpression && node.name === name && !callees.has(node));
}

export interface MethodTemplate
{
    node: Node;
    isStatic: boolean;
}

export class Monomorphizer
{
    /** untouched copies of the generic native classes of the module */
    readonly classTemplates = new Map<string, Node>();
    readonly functionTemplates = new Map<string, Node>();
    /** template methods by the name of the class that declares them (removed from its declaration) */
    readonly methodTemplates = new Map<string, Map<string, MethodTemplate>>();
    /** specialized class -> the template and the type arguments it was made from */
    readonly classes = new Map<string, { template: string; typeArgs: unknown[]; node: Node }>();
    /** specialized function -> its signature (`undefined` until registered) */
    readonly functions = new Map<string, Node>();
    /** classes made during inference, still to be inferred */
    readonly pendingClasses: Node[] = [];

    private params = new Set<string>();
    private readonly unkeyable = new Map<string, number>();
    private readonly cloneCounts = new Map<string, number>();
    private prepassDone = false;
    /** where the clones of each class template go: classes are emitted before their uses */
    private readonly classAnchors = new Map<string, unknown>();
    private readonly lateClasses: { template: string; node: Node }[] = [];
    private readonly lateFunctions: Node[] = [];

    /** runs once per program: the templates are taken out of it, and the explicit uses of class templates specialized */
    prepare(program: { statements?: unknown[] }): void
    {
        const statements = program.statements;
        if (this.prepassDone || !statements)
            return;
        this.params = declaredTypeParams(program);

        const templates = new Map<string, { node: Node; statement: unknown }>();
        for (const statement of statements)
        {
            const declaration = classDeclarationOf(statement);
            const modifiers = declaration?.modifiers as { isNative?: boolean } | undefined;
            if (declaration && modifiers?.isNative && Array.isArray(declaration.types) && declaration.types.length && typeof declaration.name === 'string' && statement === declaration)
                templates.set(declaration.name, { node: declaration, statement });
        }

        const exported = listedExports(statements);
        this.takeMethodTemplates(statements, templates, exported);
        for (const statement of [...statements])
        {
            const declaration = functionDeclarationOf(statement);
            const name = declaration?.name as string;
            if (!declaration || declaration.exported || exported.has(name) || !needsMonomorphization(declaration, templates)
                || statements.filter(other => functionDeclarationOf(other)?.name === name).length > 1 || usedAsValue(statements, name))
                continue;
            this.functionTemplates.set(name, declaration);
            statements.splice(statements.indexOf(statement), 1);
        }

        for (const [name, template] of templates)
            this.classTemplates.set(name, cloneWith(template.node, new Map()) as Node);

        const others = statements.filter(statement => ![...templates.values()].some(template => template.statement === statement));
        this.rewrite(others);
        const specialized: Node[] = [];
        while (this.pendingClasses.length)
        {
            const clone = this.pendingClasses.shift()!;
            this.rewrite(clone);
            specialized.push(clone);
        }

        for (const [name, template] of templates)
        {
            const index = statements.indexOf(template.statement);
            const clones = specialized.filter(clone => this.classes.get(clone.name as string)!.template === name);
            // the erased template goes away: its generic members may not compile without a concrete `T`
            if (clones.length)
                statements.splice(index, 1, ...clones);
            this.classAnchors.set(name, clones.at(-1) ?? template.statement);
        }
        this.prepassDone = true;
    }

    /** moves the methods to specialize per call out of the (non-exported native) classes */
    private takeMethodTemplates(statements: unknown[], classTemplates: Map<string, unknown>, exported: Set<string>): void
    {
        const classes = statements.map(classDeclarationOf).filter((declaration): declaration is Node => !!declaration);
        for (const statement of statements)
        {
            const declaration = classDeclarationOf(statement);
            const modifiers = declaration?.modifiers as { isNative?: boolean } | undefined;
            if (!declaration || statement !== declaration || !modifiers?.isNative || (declaration.implements as unknown[] | undefined)?.length || exported.has(declaration.name as string))
                continue;
            const name = declaration.name as string;
            const methods = declaration.methods as Node[];
            const taken = new Map<string, MethodTemplate>();
            for (const method of methods)
            {
                const isStatic = !!method.static;
                const methodName = method.name as string;
                if (!needsMonomorphization(method, classTemplates)
                    || methods.filter(other => other.name === methodName).length > 1
                    || some(method.body, node => node.type === ExpressionType.ParameterExpression && (node.name === 'super' || isStatic && node.name === 'this'))
                    || !isStatic && classes.some(other => baseClassName(other as never) === name && (other.methods as Node[]).some(own => own.name === methodName)))
                    continue;
                taken.set(methodName, { node: method, isStatic });
            }
            if (!taken.size)
                continue;
            declaration.methods = methods.filter(method => !taken.has(method.name as string));
            this.methodTemplates.set(name, taken);
        }
    }

    /** `new Box(x)` has to be specialized when `Box` has template methods: those need the type arguments */
    hasInstanceTemplates(name: string): boolean
    {
        return this.classTemplates.has(name) && [...this.methodTemplates.get(name)?.values() ?? []].some(template => !template.isStatic);
    }

    /** a stable textual key for a type argument, also for the ones that cannot be written as a name (unions, ..) */
    keyOf(type: unknown): string
    {
        const key = typeKey(type, this.params);
        if (key !== undefined)
            return key.replace(/[^A-Za-z0-9_$]/g, '_');
        const text = formatType(type as never);
        if (!this.unkeyable.has(text))
            this.unkeyable.set(text, this.unkeyable.size);
        return `t${this.unkeyable.get(text)}`;
    }

    /** the name of the clone of a template for `keys` */
    mangle(template: string, keys: string[]): string
    {
        return `${template}$${keys.join('$')}`;
    }

    /** throws on runaway instantiation */
    private countClone(template: string): void
    {
        const count = (this.cloneCounts.get(template) ?? 0) + 1;
        if (count > MAX_CLONES)
            throw new Error(`Too many instantiations of '${template}': does it instantiate itself with ever larger type arguments?`);
        this.cloneCounts.set(template, count);
    }

    specializeClass(name: string, typeArgs: unknown[]): string | undefined
    {
        const template = this.classTemplates.get(name)!;
        const declared = template.types as { name: string }[];
        if (typeArgs.length !== declared.length)
            return undefined;
        const keys = typeArgs.map(arg => typeKey(arg, this.params));
        if (keys.some(key => key === undefined))
            return undefined;
        const mangled = this.mangle(name, keys as string[]);
        if (!this.classes.has(mangled))
        {
            this.countClone(name);
            const bindings = new Map(declared.map((param, index) => [param.name, typeArgs[index]] as const));
            const clone = cloneWith(template, bindings) as Node;
            clone.name = mangled;
            clone.types = undefined;
            this.classes.set(mangled, { template: name, typeArgs, node: clone });
            this.pendingClasses.push(clone);
            if (this.prepassDone)
                this.lateClasses.push({ template: name, node: clone });
        }
        return mangled;
    }

    /** the clone of a function / method template for `bindings`, not yet inferred; `undefined` when it already exists */
    specializeFunction(mangled: string, template: string, declaration: Node, bindings: Map<string, unknown>): Node | undefined
    {
        if (this.functions.has(mangled))
            return undefined;
        this.countClone(template);
        const clone = cloneWith(declaration, bindings) as Node;
        clone.name = mangled;
        clone.generic = undefined;
        clone.exported = false;
        clone.static = false;
        clone.genericOwnerIsClass = false;
        this.functions.set(mangled, clone);
        this.rewrite(clone);
        this.lateFunctions.push(clone);
        return clone;
    }

    /** puts what inference made into the program, for the later phases */
    commit(program: { statements?: unknown[] }): void
    {
        const statements = program.statements;
        if (!statements)
            return;
        for (const { template, node } of this.lateClasses.splice(0))
        {
            const anchor = this.classAnchors.get(template);
            statements.splice(statements.indexOf(anchor) + 1, 0, node);
            this.classAnchors.set(template, node);
        }
        statements.push(...this.lateFunctions.splice(0));
    }

    /** rewrites the uses of class templates inside `root` */
    rewrite(root: unknown): void
    {
        // a call expression is a `new` when an instantiate expression holds it
        const instantiations = new WeakSet<object>();
        some(root, node =>
        {
            if (isObject(node.callExpression))
                instantiations.add(node.callExpression);
            return false;
        });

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
            if (value.kind === 'typeRef' && isObject(base) && base.kind === 'typeRef' && typeof base.name === 'string' && this.classTemplates.has(base.name) && Array.isArray(value.typeArgs) && value.typeArgs.length)
            {
                const mangled = this.specializeClass(base.name, value.typeArgs);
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
            if (value.source === null && isObject(method) && typeof method.name === 'string' && this.classTemplates.has(method.name) && Array.isArray(value.typeArgs) && value.typeArgs.length
                && 'arguments' in value && instantiations.has(value))
            {
                const mangled = this.specializeClass(method.name, value.typeArgs);
                if (mangled)
                {
                    method.name = mangled;
                    value.typeArgs = undefined;
                }
            }
        };
        visit(root);
    }
}

/** one per module program: a module inferred again (an import cycle) finds its templates already taken out */
const monomorphizers = new WeakMap<object, Monomorphizer>();

export function monomorphizerOf(program: object | undefined): Monomorphizer | undefined
{
    return program ? monomorphizers.get(program) : undefined;
}

export function monomorphizeNativeGenerics(program: { statements?: unknown[] }): Monomorphizer
{
    let monomorphizer = monomorphizers.get(program);
    if (!monomorphizer)
        monomorphizers.set(program, monomorphizer = new Monomorphizer());
    monomorphizer.prepare(program);
    return monomorphizer;
}
