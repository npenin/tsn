/**
 * Moves, copies and drops of the native-class locals of `owned` functions.
 *
 * A bare use of an object where its value is taken (`let b = a`, `f(a)`, `return a`) moves it, like `move a`: using `a`
 * afterwards is an error, on every path where it may have been moved. Instances of a `copy` class are duplicated instead.
 *
 * `borrow readonly a` (shared) and `borrow a` (exclusive) make a reference, held by a `let` or passed to a `borrow`
 * parameter of an owned function. A reference stays usable until its owner is used in a conflicting way: moved, changed,
 * released at the end of its scope, or (for an exclusive one) merely read. The error is reported at the next use of the
 * reference, so a reference that is not used again restricts nothing. A reference never moves the value out.
 *
 * `borrow r` of a reference, or `borrow a.child`, borrows again: using the new reference leaves the one it came from
 * usable, using that one ends the new one.
 *
 * A method of an `owned` native class borrows `this`, exclusively when its body changes it (inferred). While the
 * arguments are evaluated, the receiver is only reserved, so they may still read it (`v.push(v.len())`).
 *
 * Releasing stays conservative: a local is freed only when it holds an instance this
 * function created (`new`, a copy, or a move of another such local) and every other use reads or writes a scalar field
 * or compares it. Anything else may keep the pointer, so the value leaks. A wrong "no" costs memory; a wrong "yes" is a
 * use-after-free.
 *
 * The result is written on the AST for the backend:
 *  - `ownershipDrop` on a declaration: release it when its scope is left;
 *  - `ownershipUse` on an identifier: `move` (null the slot, so the release is a no-op: the drop flag), `copy` or `drop`;
 *  - `ownershipRelease` on an assignment: release the previous value of that local.
 */
import type { SourcePosition } from '../../parser/types.js';

type Node = Record<string, any>;
type Report = (message: string, loc: any) => void;

/** `exclusive`: the body changes `this` */
type Method = { node: Node, className: string, exclusive: boolean };

type ClassInfo = {
    copy: boolean;
    fields: Set<string>;
    scalarFields: Set<string>;
    /** the fields holding a borrow; a class with some makes values that depend on what they were built from */
    borrowFields: Map<string, { exclusive: boolean, className: string }>;
    constructorNode: Node | undefined;
    /** the other fields holding an object, with its class */
    fieldClasses: Map<string, string>;
    /** the methods known to borrow `this` and nothing more */
    methods: Map<string, Method>;
    /** the constructor parameters that end up in a borrow field */
    storedParameters: Set<string>;
};

/** the ownership operators that hand the object on without giving it up */
const lendingOperators = new Set(['borrow', 'borrow readonly', 'clone']);
const comparisons = new Set(['==', '===', '!=', '!==', 'instanceof']);
const logical = new Set(['&&', '||', '??']);

/** field types whose value cannot point into the instance that holds it */
const scalarTypes = new Set(['i1', 'i8', 'i16', 'i32', 'i64', 'u8', 'u16', 'u32', 'u64', 'f32', 'f64', 'float', 'double', 'number', 'boolean']);

function isScalar(type: Node | undefined): boolean
{
    // `i32` is declared as a native type wrapping its machine kind; `number` and `boolean` by name
    return scalarTypes.has((type?.['kind'] === 'native' ? type['native']?.kind : type?.['name']) as string);
}

/** a raw pointer (not a class reference): copying the bits copies it */
function isRawPointer(type: Node | undefined): boolean
{
    if (type?.['kind'] === 'native')
        return type['native']?.kind === 'ptr' && type['native'].to?.kind !== 'struct';
    return type?.['name'] === 'ptr';
}

/** not part of the code: positions, types, operator declarations and the contexts inference hangs on nodes */
const skippedKeys = new Set(['loc', 'declaredType', 'returnType', 'overloads', 'generic', 'types', 'implements', 'inferenceContext']);

/** the AST nodes directly under `node` */
function childrenOf(node: Node): Node[]
{
    const children: Node[] = [];
    const add = (value: unknown) =>
    {
        if (Array.isArray(value))
            value.forEach(add);
        else if (value && typeof value === 'object')
            children.push(value as Node);
    };
    // `constructor` is also a property of every object: `Object.keys` only gives the one a node owns
    for (const key of Object.keys(node))
        if (!skippedKeys.has(key))
            add(node[key]);
    return children;
}

function visit(node: Node, enter: (node: Node) => void, seen: Set<object> = new Set()): void
{
    if (seen.has(node))
        return;
    seen.add(node);
    enter(node);
    for (const child of childrenOf(node))
        visit(child, enter, seen);
}

const isFunction = (node: Node) => !!node['parameters'] && !!node['body'];
const isIdentifier = (node: Node | undefined) => node?.['type'] === 'param';
const memberName = (member: Node | undefined): string => member?.['value'] ?? member?.['name'];
const typeName = (type: Node | undefined): string | undefined => type?.['name'] ?? type?.['native']?.to?.name?.replace(/^class\./, '');

export function analyseOwnership(program: unknown, report: Report): void
{
    const classes = new Map<string, ClassInfo>();
    const classNodes: Node[] = [];
    const ownedFunctions: Node[] = [];
    /** module functions by name; `null` when the name is ambiguous */
    const functions = new Map<string, Node | null>();

    visit(program as Node, node =>
    {
        if (node['statementKind'] === 'class-declaration')
        {
            classNodes.push(node);
            if (node['modifiers']?.isNative)
                classes.set(node['name'], {
                    copy: !!node['modifiers'].isCopy,
                    fields: new Set(node['properties'].filter((p: Node) => !p['static']).map((p: Node) => p['name'])),
                    scalarFields: new Set(node['properties'].filter((p: Node) => !p['static'] && isScalar(p['type'])).map((p: Node) => p['name'])),
                    borrowFields: new Map(node['properties'].filter((p: Node) => p['borrow']).map((p: Node) => [p['name'], { exclusive: p['borrow'] === 'exclusive', className: typeName(p['type'])! }])),
                    fieldClasses: new Map(node['properties'].filter((p: Node) => !p['static'] && !p['borrow'] && typeName(p['type'])).map((p: Node) => [p['name'], typeName(p['type'])!])),
                    methods: new Map(),
                    constructorNode: Object.hasOwn(node, 'constructor') ? node.constructor as unknown as Node | undefined : undefined,
                    storedParameters: new Set(),
                });
            if (node['modifiers']?.isOwned)
            {
                ownedFunctions.push(...node['methods']);
                if (Object.hasOwn(node, 'constructor') && node.constructor)
                    ownedFunctions.push(node.constructor as unknown as Node);
            }
        }
        if (node['type'] === 'function-declaration' && node['isOwned'])
            ownedFunctions.push(node);
        // methods carry a visibility; only functions are called by name
        if (node['type'] === 'function-declaration' && !('visibility' in node))
            functions.set(node['name'], functions.has(node['name']) && functions.get(node['name']) !== node ? null : node);
    });

    for (const node of classNodes)
        if (node['modifiers']?.isCopy)
            checkCopyClass(node, report);

    for (const node of classNodes)
        checkBorrowFields(node, classes, report);

    const checked = new Set(ownedFunctions);
    const methods = collectMethods(classNodes, classes, checked);

    const analysis = (fn: Node, report: Report) => new FunctionAnalysis(fn, classes, functions, checked, methods.get(fn), [...classes.values()].find(info => info.constructorNode === fn), report);

    // every method starts as only reading `this`; one that turns out to need more can make its callers need more too
    let changed = true;
    while (changed)
    {
        changed = false;
        for (const [fn, method] of methods)
            if (!method.exclusive && analysis(fn, () => { }).changesThis())
                changed = method.exclusive = true;
    }

    for (const fn of checked)
        if (fn['returnBorrow'] && (fn['isAsync'] || 'visibility' in fn && !methods.has(fn)))
            report(`A static, inherited, overloaded or async method or function cannot return a borrow yet ('${fn['name']}')`, fn['loc']);
        else if (fn['body'] && !fn['isAsync'])
            analysis(fn, report).run();
}

/**
 * The methods whose calls are followed: owned instance methods of native classes without inheritance, not overloaded.
 */
function collectMethods(classNodes: Node[], classes: Map<string, ClassInfo>, checked: Set<Node>): Map<Node, Method>
{
    const extended = new Set(classNodes.map(node => node['extends']?.name ?? node['extends']));
    const result = new Map<Node, Method>();
    for (const node of classNodes)
    {
        const info = classes.get(node['name']);
        if (!info || node['extends'] || extended.has(node['name']))
            continue;
        for (const fn of node['methods'] as Node[])
            if (checked.has(fn) && !fn['static'] && !fn['isAsync'] && fn['body'] && (node['methods'] as Node[]).filter(other => other['name'] === fn['name']).length === 1)
            {
                const method = { node: fn, className: node['name'], exclusive: false };
                info.methods.set(fn['name'], method);
                result.set(fn, method);
            }
    }
    return result;
}

/** a `copy` class is duplicated bit for bit, so nothing in it may need a release of its own */
function checkCopyClass(node: Node, report: Report): void
{
    const name = node['name'];
    if (!node['modifiers'].isNative)
        report(`'copy' requires a native class: '${name}' is not native`, node['loc']);
    if (node['extends'])
        report(`A copy class cannot extend another one ('${name}')`, node['loc']);
    for (const property of node['properties'] as Node[])
        if (!property['static'] && !isScalar(property['type']) && !isRawPointer(property['type']))
            report(`Field '${property['name']}' of copy class '${name}' is not a copy type (a number, a boolean or a ptr)`, property['loc'] ?? node['loc']);
    for (const method of node['methods'] as Node[])
        if (method['name'] === 'drop')
            report(`Copy class '${name}' cannot define drop(): each copy would run it`, method['loc'] ?? node['loc']);
}

/** where a value taken from an expression comes from: a new instance, a local, or unknown */
type Origin = { from: 'new', className: string, dependencies?: Loan | undefined } | { from: 'local', name: string } | undefined;

type Local = {
    className: string;
    info: ClassInfo;
    /** its `let` statement; absent for a parameter */
    declaration?: Node;
    origins: Set<string>;
    unknownOrigin: boolean;
    /** a use that may keep the pointer */
    escapes: boolean;
    /** holds a reference, not the value */
    ref: boolean;
};

/**
 * What a reference points into: names of locals, or `@name` for what the `borrow` parameter `name` was given.
 * `dead` records the first conflicting use of an owner: using the reference afterwards is an error.
 */
type Loan = {
    owners: Set<string>,
    exclusive: boolean,
    /** the references this one was borrowed through: using it does not end them */
    parents?: Set<string> | undefined,
    dead?: { owner: string, what: string, line: number | undefined } | undefined
};

/** what a borrowed argument (or receiver) points into */
type Borrowed = { owners: Set<string>, parents: Set<string> };

const union = (values: Iterable<Set<string> | undefined>) => new Set([...values].flatMap(value => [...value ?? []]));

type State = {
    /** per local: the position of a move on some path, absent while the value is surely there */
    moved: Map<string, SourcePosition | true | undefined>;
    /** per reference (a local, or `#n` for an argument of the call being evaluated) */
    loans: Map<string, Loan>;
};

/** the value of an expression that is a reference; `from` names the reference it was handed on from */
type Reference = Loan & { className: string, from?: string };

type Jumps = { breaks: State[], continues: State[], depth: number };

/** how an owner is used, as far as references to it care: only an exclusive one minds a `read` */
type Access = 'read' | 'changed' | 'moved' | 'borrowed again' | 'released at the end of its scope';

const isBorrow = (node: Node | undefined) => node?.['type'] === 'unary' && (node['operator'] === 'borrow' || node['operator'] === 'borrow readonly');

/** `a.b.c` -> `a` */
function rootOf(node: Node): Node
{
    while (node['type'] === 'member')
        node = node['source'];
    return node;
}

/** `this.name` */
function thisField(node: Node | undefined): string | undefined
{
    return node?.['type'] === 'member' && node['source']?.name === 'this' ? node['member']?.value ?? node['member']?.name : undefined;
}

/**
 * Every borrow field must be set, from a parameter, by a statement of the constructor itself: that is what tells which
 * arguments a new instance borrows.
 */
function checkBorrowFields(node: Node, classes: Map<string, ClassInfo>, report: Report): void
{
    const info = classes.get(node['name']);
    const borrowed = (node['properties'] as Node[]).filter(property => property['borrow']);
    if (!borrowed.length)
        return;
    if (!info)
        return report(`A borrow field requires a native class: '${node['name']}' is not native`, node['loc']);

    const unset = new Set(info.borrowFields.keys());
    for (const statement of info.constructorNode?.['body']?.statements ?? [])
    {
        const expression = statement.expression;
        const field = thisField(expression?.left);
        if (field === undefined || !info.borrowFields.has(field))
            continue;
        const value = isBorrow(expression.right) ? expression.right.operand : expression.right;
        if (isIdentifier(value))
        {
            unset.delete(field);
            info.storedParameters.add(value.name);
        }
    }
    for (const field of unset)
        report(`The borrow field '${field}' of '${node['name']}' must be set from a borrow parameter by the constructor (this.${field} = <parameter>)`, node['loc']);
}

/**
 * The parameters a function's returned reference may point into: the `borrow(...)` list, or the only `borrow`
 * parameter. A string says why it cannot be told.
 */
function returnSources(fn: Node): string[] | string
{
    const borrowed: string[] = (fn['parameters'] as Node[]).filter(parameter => parameter['borrow']).map(parameter => parameter['name']);
    // a method borrows `this` as well
    if ('visibility' in fn && !fn['static'])
        borrowed.unshift('this');
    const listed: string[] | undefined = fn['returnBorrow'].from;
    if (!listed)
        return borrowed.length === 1 ? borrowed : `Cannot tell what '${fn['name']}' returns a borrow of: write 'borrow(<parameters>)' (it has ${borrowed.length} candidates)`;
    const unknown = listed.find(name => !borrowed.includes(name));
    if (unknown !== undefined)
        return unknown === 'static'
            ? `'borrow(${unknown})' is not supported yet`
            : `'borrow(${unknown})': '${unknown}' is not a borrow parameter of '${fn['name']}'`;
    return listed.length ? listed : `'borrow()' needs at least one parameter`;
}

function countDeclarations(fn: Node): Map<string, number>
{
    const declarations = new Map<string, number>();
    const count = (name: unknown) =>
    {
        if (typeof name === 'string')
            declarations.set(name, (declarations.get(name) ?? 0) + 1);
    };
    for (const parameter of fn['parameters'] as Node[])
        count(parameter['name']);
    visit(fn['body'], node =>
    {
        if (node['statementKind'] === 'variable-declaration' || node['type'] === 'parameter-declaration' || node['type'] === 'function-declaration')
            count(node['name']);
        count(node['catchVariable']);
    });
    return declarations;
}

class FunctionAnalysis
{
    private readonly locals = new Map<string, Local>();
    private declarations = new Map<string, number>();
    private readonly uses: { node: Node, name: string, use: 'move' | 'copy' | 'drop' }[] = [];
    private readonly assignments: { node: Node, name: string }[] = [];
    private readonly reported = new Set<Node>();
    /** `undefined`: the current point is unreachable */
    private state: State | undefined = { moved: new Map(), loans: new Map() };
    private jumps: Jumps[] = [];
    /** the locals of each enclosing block, innermost last */
    private scopes: string[][] = [];
    private temporaries = 0;
    /** what a returned reference may point into, for a function with a `borrow` return type */
    private sources: string[] = [];

    /** whether something needed more than a readonly borrow of `this` */
    private needsThis = false;

    /** `method`: set when `fn` is one whose calls are followed. `constructedClass`: the class whose constructor `fn` is */
    constructor(private readonly fn: Node, private readonly classes: Map<string, ClassInfo>, private readonly functions: Map<string, Node | null>,
        private readonly checked: Set<Node>, private readonly method: Method | undefined, private readonly constructedClass: ClassInfo | undefined, private readonly report: Report) { }

    /** a dry run: nothing is written on the AST */
    changesThis(): boolean
    {
        this.analyse();
        return this.needsThis;
    }

    run(): void
    {
        this.analyse();
        this.mark();
    }

    private analyse(): void
    {
        this.declarations = countDeclarations(this.fn);
        if (this.fn['returnBorrow'])
        {
            const sources = returnSources(this.fn);
            if (typeof sources === 'string')
                this.report(sources, this.fn['loc']);
            else
                this.sources = sources;
        }
        for (const parameter of this.fn['parameters'] as Node[])
        {
            const className = this.classNameOf(parameter['declaredType']);
            if (!className)
                continue;
            const local = this.declare(parameter['name'], className);
            if (!local)
                continue;
            local.unknownOrigin = true;
            if (parameter['borrow'])
            {
                local.ref = true;
                this.state!.loans.set(parameter['name'], { owners: new Set([`@${parameter['name']}`]), exclusive: parameter['borrow'] === 'exclusive' });
            }
        }
        if (this.method)
        {
            this.declarations.set('this', 1);
            const self = this.declare('this', this.method.className)!;
            self.unknownOrigin = true;
            self.ref = true;
            this.state!.loans.set('this', { owners: new Set(['@this']), exclusive: this.method.exclusive });
        }
        this.statement(this.fn['body']);
    }

    private classNameOf(type: Node | undefined): string | undefined
    {
        const name = typeName(type);
        return name !== undefined && this.classes.has(name) ? name : undefined;
    }

    /** Starts tracking a name. A shadowed name is left alone: the analysis follows names, not bindings. */
    private declare(name: unknown, className: string): Local | undefined
    {
        if (typeof name !== 'string' || this.declarations.get(name) !== 1)
            return undefined;
        let local = this.locals.get(name);
        if (!local)
            this.locals.set(name, local = { className, info: this.classes.get(className)!, origins: new Set(), unknownOrigin: false, escapes: false, ref: false });
        this.state?.moved.set(name, undefined);
        return local;
    }

    private localOf(node: Node | undefined): Local | undefined
    {
        return isIdentifier(node) ? this.locals.get(node!['name']) : undefined;
    }

    // --- uses ---

    private error(node: Node, message: string): void
    {
        if (this.reported.has(node))
            return;
        this.reported.add(node);
        this.report(message, node['loc']);
    }

    /** the local named by `node` is used here: its value must still be there, and its borrow still valid */
    private check(node: Node): void
    {
        const name = node['name'];
        const at = (line: number | undefined) => line === undefined ? '' : ` at line ${line}`;
        const moved = this.state?.moved.get(name);
        if (moved)
            this.error(node, `Use of moved value '${name}'${moved === true ? '' : ` (moved${at(moved.line)})`}`);
        const dead = this.state?.loans.get(name)?.dead;
        if (dead)
            this.error(node, `'${name}' borrows '${dead.owner.replace(/^@/, '')}', which was ${dead.what}${at(dead.line)} while borrowed`);
    }

    /** a reference and those it was borrowed through */
    private lineage(name: string): Set<string>
    {
        return new Set([name, ...this.state?.loans.get(name)?.parents ?? []]);
    }

    /** something wants to change what `owners` point to, and only has a readonly borrow of it */
    private needsExclusive(owners: Iterable<string> | undefined): void
    {
        if (new Set(owners).has('@this'))
            this.needsThis = true;
    }

    /** `name` now holds `loan`: what was borrowed through its previous reference is no longer related to it */
    private setLoan(name: string, loan: Loan): void
    {
        const without = (parents: Set<string>) => new Set([...parents].filter(parent => parent !== name));
        for (const [other, current] of this.state?.loans ?? [])
            if (current.parents?.has(name))
                this.state!.loans.set(other, { ...current, parents: without(current.parents) });
        this.state?.loans.set(name, loan.parents ? { ...loan, parents: without(loan.parents) } : loan);
    }

    /** invalidates the references that cannot live through this use of `owner` */
    private access(owner: string, what: Access, node: Node | undefined, except?: Set<string>): void
    {
        for (const [name, loan] of this.state?.loans ?? [])
            if (!except?.has(name) && !loan.dead && loan.owners.has(owner) && (what !== 'read' || loan.exclusive))
                this.state!.loans.set(name, { ...loan, dead: { owner, what, line: node?.['loc']?.start?.line } });
    }

    /** a use of a local, owner or reference */
    private touch(node: Node, what: Access): void
    {
        const name = node['name'];
        this.check(node);
        if (!this.locals.get(name)!.ref)
            return this.access(name, what, node);
        const loan = this.state?.loans.get(name);
        for (const owner of loan?.owners ?? [])
            this.access(owner, what, node, this.lineage(name));
    }

    /** the value behind these owners may now be kept by someone: it can no longer be released */
    private keep(node: Node, owners: Iterable<string>): void
    {
        for (const owner of owners)
            if (owner.startsWith('@'))
                this.error(node, `'${owner.substring(1)}' is borrowed: it cannot be kept, stored or captured, nor have a method called that may keep it`);
            else
                this.locals.get(owner)!.escapes = true;
    }

    private escape(node: Node, local: Local): void
    {
        this.touch(node, 'changed');
        if (local.ref)
            this.keep(node, this.state?.loans.get(node['name'])?.owners ?? []);
        else
        {
            local.escapes = true;
            // whoever gets the value can read its borrow fields
            if (this.holdsBorrows(local))
                this.keep(node, this.closure(this.state?.loans.get(node['name'])?.owners ?? []));
        }
    }

    /** the value of a local is taken: moved out, or duplicated for a copy class */
    private take(node: Node, local: Local, use: 'move' | 'drop', explicit: boolean = false): Origin
    {
        const copied = use === 'move' && local.info.copy;
        if (local.ref && (!copied || explicit))
        {
            this.check(node);
            this.error(node, `Cannot move out of a borrow ('${node['name']}')`);
            return undefined;
        }
        this.touch(node, copied ? 'read' : 'moved');
        this.uses.push({ node, name: node['name'], use: copied ? 'copy' : use });
        if (!copied)
            this.state?.moved.set(node['name'], node['loc']?.start ?? true);
        return { from: 'local', name: node['name'] };
    }

    // --- values holding borrows ---

    /** an owner of a class with borrow fields */
    private holdsBorrows(local: Local | undefined): boolean
    {
        return !!local && !local.ref && local.info.borrowFields.size > 0;
    }

    /** `owners` plus what the values among them borrow, transitively */
    private closure(owners: Iterable<string>): Set<string>
    {
        const result = new Set(owners);
        // a `Set` also visits what is added while it is iterated
        for (const owner of result)
            if (this.holdsBorrows(this.locals.get(owner)))
                for (const dependency of this.state?.loans.get(owner)?.owners ?? [])
                    result.add(dependency);
        return result;
    }

    /** `w.field` where `field` holds a borrow and `w` is a tracked value or reference */
    private borrowField(node: Node | undefined): { local: Local, exclusive: boolean, className: string } | undefined
    {
        if (node?.['type'] !== 'member')
            return undefined;
        const source = node['source'];
        const local = this.localOf(source);
        const className = local?.className ?? this.borrowField(source)?.className;
        const field = className ? this.classes.get(className)?.borrowFields.get(memberName(node['member'])) : undefined;
        if (!field || !this.classes.has(field.className))
            return undefined;
        return { local: this.localOf(rootOf(node))!, exclusive: field.exclusive, className: field.className };
    }

    /**
     * Evaluates `new C(...)`. For a class with borrow fields, the result is what the new value depends on: what was
     * borrowed for the constructor parameters that end up in those fields.
     */
    private construct(node: Node): { className: string | undefined, dependencies: Loan | undefined }
    {
        const method = node['callExpression']?.method;
        const className: string = method?.name ?? method?.value;
        const info = this.classes.get(className);
        const borrowed = this.arguments(node['callExpression'].arguments, info?.constructorNode);
        if (!info?.borrowFields.size)
            return { className: info && className, dependencies: undefined };
        const stored = [...info.storedParameters].map(parameter => borrowed.get(parameter));
        const exclusive = [...info.borrowFields.values()].some(field => field.exclusive);
        return { className, dependencies: { owners: union(stored.map(value => value?.owners)), parents: union(stored.map(value => value?.parents)), exclusive } };
    }

    /** the function or method called, when it is one of this module */
    private calleeOf(node: Node): { fn: Node, receiver?: Node, method?: Method } | undefined
    {
        const method = node['method'];
        if (!node['source'] && isIdentifier(method) && !this.localOf(method))
        {
            const fn = this.functions.get(method['name']);
            return fn ? { fn } : undefined;
        }
        const receiver: Node | undefined = node['source'] ?? (method?.type === 'member' ? method['source'] : undefined);
        if (!receiver)
            return undefined;
        const className = this.placeClass(receiver);
        const target = className === undefined ? undefined : this.classes.get(className)!.methods.get(memberName(node['source'] ? method : method['member']));
        return target && { fn: target.node, receiver, method: target };
    }

    private returnsBorrow(node: Node | undefined): boolean
    {
        return node?.['type'] === 'call' && !!this.calleeOf(node)?.fn['returnBorrow'];
    }

    /**
     * The class of what a place names, when it can be borrowed: a local, a field of a place holding an object, or the
     * result of a call returning a borrow.
     */
    private placeClass(node: Node | undefined): string | undefined
    {
        if (!node)
            return undefined;
        if (isIdentifier(node))
            return this.localOf(node)?.className;
        if (node['type'] === 'member')
        {
            const source = this.placeClass(node['source']);
            const info = source === undefined ? undefined : this.classes.get(source);
            const field = memberName(node['member']);
            const name = info?.borrowFields.get(field)?.className ?? info?.fieldClasses.get(field);
            return name !== undefined && this.classes.has(name) ? name : undefined;
        }
        return this.returnsBorrow(node) ? this.classNameOf(this.calleeOf(node)!.fn['returnType']) : undefined;
    }

    /** whether the value of this expression is a reference */
    private isReference(node: Node | undefined): boolean
    {
        if (!node)
            return false;
        if (this.borrowField(node))
            return true;
        if (isBorrow(node))
            return this.placeClass(node['operand']) !== undefined;
        if (node['type'] === 'ternary')
            return this.isReference(node['second']) && this.isReference(node['third']);
        return !!this.localOf(node)?.ref || this.returnsBorrow(node);
    }

    /** the reference held by a borrow field, as read through its holder */
    private readField(node: Node, field: { local: Local, exclusive: boolean, className: string }): Reference
    {
        const root = rootOf(node);
        this.touch(root, 'read');
        const holder = root['name'];
        const own = this.state?.loans.get(holder)?.owners ?? [];
        // through a reference, the value referred to; through the value itself, what it borrows
        const owners = this.closure(field.local.ref ? own : [holder, ...own]);
        if (!field.local.ref)
            owners.delete(holder);
        const exclusive = field.exclusive && (!field.local.ref || !!this.state?.loans.get(holder)?.exclusive);
        // only one exclusive reference taken from the field at a time
        if (exclusive)
            for (const owner of owners)
                this.access(owner, 'borrowed again', node, this.lineage(holder));
        return { owners, exclusive, className: field.className, parents: this.lineage(holder) };
    }

    /**
     * Borrows what a place names. `reserve`: other readers are not ended yet, as for a receiver while the arguments are
     * evaluated. `refusal` replaces the message when only a readonly borrow of the place is at hand.
     */
    private lend(node: Node, exclusive: boolean, reserve: boolean = false, refusal?: string): Reference | undefined
    {
        const field = this.borrowField(node);
        if (field || node['type'] === 'call')
        {
            const reference = field ? this.readField(node, field) : this.call(node);
            if (reference && exclusive && !reference.exclusive)
            {
                this.needsExclusive(reference.owners);
                this.error(node, refusal ?? 'Cannot borrow exclusively through a readonly borrow');
            }
            return reference && { ...reference, exclusive };
        }
        if (node['type'] === 'member')
        {
            const base = this.lend(node['source'], exclusive, reserve, refusal);
            return base && { ...base, className: this.placeClass(node)! };
        }
        const local = this.localOf(node)!;
        const name = node['name'];
        const current = this.state?.loans.get(name);
        this.check(node);
        if (local.ref && exclusive && !current?.exclusive)
        {
            this.needsExclusive(current?.owners);
            this.error(node, refusal ?? `Cannot borrow '${name}' exclusively: it is a readonly borrow`);
        }
        const owners = new Set(local.ref ? current?.owners : [name]);
        const parents = this.lineage(name);
        for (const owner of owners)
            this.access(owner, exclusive && !reserve ? 'borrowed again' : 'read', node, parents);
        // a reference to a value holding borrows needs what it borrows too
        return { owners: this.closure(owners), exclusive, className: local.className, parents, ...(local.ref ? { from: name } : {}) };
    }

    /**
     * The reference an expression makes: `borrow x`, a reference handed on by name, the result of a function returning
     * a borrow, or a choice between those. `undefined`, with nothing evaluated, when it is none of them.
     */
    private borrowOf(node: Node): Reference | undefined
    {
        if (!this.isReference(node))
            return undefined;
        if (node['type'] === 'call')
            return this.call(node);
        const field = this.borrowField(node);
        if (field)
            return this.readField(node, field);
        if (node['type'] === 'ternary')
        {
            this.read(node['first']);
            const branches: Reference[] = [];
            const branch = (value: Node) =>
            {
                const reference = this.borrowOf(value);
                if (reference)
                    branches.push(reference);
            };
            this.either(() => branch(node['second']), () => branch(node['third']));
            if (!branches.length)
                return undefined;
            return {
                owners: union(branches.map(reference => reference.owners)),
                parents: union(branches.map(reference => reference.parents)),
                exclusive: branches.every(reference => reference.exclusive),
                className: branches[0]!.className,
            };
        }
        if (isBorrow(node))
            return this.lend(node['operand'], node['operator'] === 'borrow');
        // handed on by name: it stands for the same borrow, not for one taken through it
        const current = this.state?.loans.get(node['name']);
        const reference = this.lend(node, !!current?.exclusive);
        return reference && { ...reference, parents: current?.parents };
    }

    /** `let r = ...` or `r = ...` where the value is a reference; `false` when it is not one */
    private bindReference(name: string, node: Node, value: Node | undefined): boolean
    {
        if (!this.isReference(value))
            return false;
        const loan = this.borrowOf(value!);
        if (!loan)
            return true;
        // an exclusive reference is not duplicated: handing it on by name empties the one it came from
        if (isIdentifier(value) && loan.exclusive)
            this.state?.moved.set(loan.from!, value!['loc']?.start ?? true);

        const existing = this.locals.get(name);
        if (existing && !existing.ref)
        {
            this.error(node, `'${name}' owns its value: it cannot hold a borrow`);
            return true;
        }
        const local = existing ?? this.declare(name, loan.className);
        if (!local)
        {
            // an untracked alias
            this.keep(node, loan.owners);
            return true;
        }
        local.ref = true;
        this.state?.moved.set(name, undefined);
        this.setLoan(name, { owners: loan.owners, exclusive: loan.exclusive, parents: loan.parents });
        return true;
    }

    // --- calls ---

    /** Evaluates a call. The result is the reference it returns, when the function returns a borrow. */
    private call(node: Node): Reference | undefined
    {
        const resolved = this.calleeOf(node);
        const callee = resolved?.fn;
        if (!resolved?.method)
            this.unknownReceiver(node);

        const borrowed = this.arguments(node['arguments'], callee, resolved?.method && { node: resolved.receiver!, method: resolved.method });

        if (!callee?.['returnBorrow'])
            return undefined;
        // the result keeps borrowed whatever was borrowed for the parameters it may come from
        const sources = returnSources(callee);
        const from = typeof sources === 'string' ? [] : sources.map(source => borrowed.get(source));
        const owners = union(from.map(value => value?.owners));
        const className = this.classNameOf(callee['returnType']);
        if (!className)
        {
            this.keep(node, owners);
            return undefined;
        }
        return { owners, parents: union(from.map(value => value?.parents)), exclusive: callee['returnBorrow'].exclusive, className };
    }

    /** what a call this analysis does not follow does to the object it is made on, if any */
    private unknownReceiver(node: Node): void
    {
        const method = node['method'];
        const receiver: Node | undefined = node['source'] ?? (method?.type === 'member' ? method['source'] : undefined);
        const root = receiver && rootOf(receiver);
        const target = root && this.localOf(root);
        if (!target)
        {
            this.evaluate(node['source']);
            this.evaluate(method);
            return;
        }
        if (target.ref)
        {
            let first = receiver!;
            while (first !== root && first['source'] !== root)
                first = first['source'];
            const field = memberName(first === root ? (node['source'] ? method : method['member']) : first['member']);
            // the method of a field gets that object, and a function held by a field gets none: the borrowed one is not kept
            if (target.info.fields.has(field) && !target.info.borrowFields.has(field))
            {
                if (first === root || target.info.scalarFields.has(field))
                    return this.touch(root!, 'read');
                const loan = this.state?.loans.get(root!['name']);
                if (!loan?.exclusive)
                {
                    this.needsExclusive(loan?.owners);
                    this.error(root!, `Cannot call a method through the readonly borrow '${root!['name']}': it may change it`);
                }
                return this.touch(root!, 'changed');
            }
        }
        // an unknown method may keep the object
        this.escape(root!, target);
    }

    /**
     * Evaluates the arguments of a call to `callee` (a function, method or constructor of this module, when known). The
     * result maps each parameter that was given a reference, and `this`, to what that reference points into.
     */
    private arguments(list: Node[], callee: Node | undefined, receiver?: { node: Node, method: Method }): Map<string, Borrowed>
    {
        const temporaries: [string, Node, boolean][] = [];
        /** per parameter name: what its borrowed argument points into */
        const borrowed = new Map<string, Borrowed>();
        const hold = (node: Node, loan: Loan, self: boolean) =>
        {
            const temporary = `#${this.temporaries++}`;
            this.state?.loans.set(temporary, loan);
            temporaries.push([temporary, node, self]);
            return temporary;
        };

        // the receiver comes first, only reserved: the arguments may still read it
        let activate: (() => void) | undefined;
        if (receiver)
        {
            const { node, method } = receiver;
            const reference = this.lend(node, method.exclusive, true, `Cannot call '${method.node['name']}' on a readonly borrow: it changes 'this'`);
            if (reference)
            {
                const parents = reference.parents ?? new Set<string>();
                const temporary = hold(node, { owners: reference.owners, exclusive: false, parents }, true);
                borrowed.set('this', { owners: reference.owners, parents });
                const local = this.localOf(node);
                const direct = local && !local.ref ? [node['name'] as string] : reference.owners;
                if (method.exclusive)
                    activate = () =>
                    {
                        for (const owner of direct)
                            this.access(owner, 'changed', node, new Set([temporary, ...parents]));
                    };
            }
        }

        list.forEach((argument, index) =>
        {
            const parameter = callee?.['parameters'][index];
            const owner = this.localOf(argument);
            // a copy class reference given to a parameter taking a value is copied
            const copied = owner?.ref && owner.info.copy && !parameter?.borrow;
            const loan = copied ? undefined : this.borrowOf(argument);
            if (!loan)
            {
                if (parameter?.borrow && owner)
                    this.error(argument, `'${argument['name']}' is borrowed by the parameter '${parameter.name}': pass 'borrow ${argument['name']}'`);
                this.value(argument);
                return;
            }
            if (!callee || !this.checked.has(callee))
                this.error(argument, 'A borrow can only be passed to an owned function of this module');
            else if (!parameter?.borrow)
                this.error(argument, `Cannot move out of a borrow: parameter '${parameter?.name}' takes ownership`);
            else if (parameter.borrow === 'exclusive' && !loan.exclusive)
            {
                this.needsExclusive(loan.owners);
                this.error(argument, `Parameter '${parameter.name}' needs an exclusive borrow, not a readonly one`);
            }
            // only a parameter whose uses are checked is known not to keep what it is given
            else if (!this.isChecked(callee, parameter))
                this.keep(argument, loan.owners);
            if (parameter)
                borrowed.set(parameter.name, { owners: loan.owners, parents: loan.parents ?? new Set() });
            hold(argument, { owners: loan.owners, exclusive: parameter?.borrow ? parameter.borrow === 'exclusive' : loan.exclusive, parents: loan.parents }, false);
        });

        // the call starts: from here an exclusive receiver excludes everything else
        activate?.();

        // every borrowed argument must have survived the evaluation of the others
        for (const [temporary, node, self] of temporaries)
        {
            const dead = this.state?.loans.get(temporary)?.dead;
            if (dead)
                this.error(node, `'${dead.owner.replace(/^@/, '')}' is borrowed by ${self ? 'the receiver of this call' : 'this argument'} and ${dead.what} by another ${self ? 'part' : 'one'} of the same call`);
            this.state?.loans.delete(temporary);
        }
        return borrowed;
    }

    private isChecked(callee: Node, parameter: Node): boolean
    {
        return !callee['isAsync'] && !!callee['body'] && !!this.classNameOf(parameter['declaredType']) && countDeclarations(callee).get(parameter['name']) === 1;
    }

    // --- returns ---

    /** `return` in a function with a `borrow` return type: a reference into the parameters it names, and nothing else */
    private returnReference(statement: Node): void
    {
        const returned = statement['value'];
        const loan = returned && this.borrowOf(returned);
        if (!loan)
        {
            this.value(returned);
            this.error(statement, `'${this.fn['name']}' returns a borrow: this does not return one`);
            return;
        }
        if (this.fn['returnBorrow'].exclusive && !loan.exclusive)
        {
            this.needsExclusive(loan.owners);
            this.error(returned, `'${this.fn['name']}' returns an exclusive borrow, not a readonly one`);
        }
        for (const owner of loan.owners)
            if (!owner.startsWith('@'))
                this.error(returned, `Returns a borrow of the local '${owner}'`);
            else if (this.sources.length && !this.sources.includes(owner.substring(1)))
                this.error(returned, `Returns a borrow of '${owner.substring(1)}', which is not in the 'borrow(${this.sources.join(', ')})' of the return type`);
    }

    // --- expressions ---

    /** an expression whose value is taken (initializer, argument, returned value, ...) */
    private value(node: Node | undefined, intoLocal: boolean = false): Origin
    {
        if (!node)
            return undefined;
        const local = this.localOf(node);
        if (local)
        {
            if (this.holdsBorrows(local) && !intoLocal)
            {
                // first, as only one error is reported per node and this one says what to change
                this.error(node, `'${node['name']}' holds borrows: it can only be kept in a local or lent, not passed, returned or stored yet`);
                this.escape(node, local);
                return undefined;
            }
            return this.take(node, local, 'move');
        }
        if (this.borrowField(node))
        {
            this.borrowOf(node);
            this.error(node, 'Cannot move out of a borrow field');
            return undefined;
        }
        if (node['type'] === 'unary' && node['operator'] === 'move')
        {
            const moved = this.localOf(node['operand']);
            return moved && !this.holdsBorrows(moved) ? this.take(node['operand'], moved, 'move', true) : this.value(node['operand'], intoLocal);
        }
        if (this.returnsBorrow(node))
        {
            this.call(node);
            this.error(node, `Cannot move out of a borrow: '${this.calleeOf(node)!.fn['name']}' returns one`);
            return undefined;
        }
        if (isBorrow(node) && this.placeClass(node['operand']) !== undefined)
        {
            this.error(node, 'A borrow cannot be stored or returned yet');
            return undefined;
        }
        if (node['type'] === 'instantiate')
        {
            const { className, dependencies } = this.construct(node);
            if (dependencies && !intoLocal)
            {
                this.error(node, `A '${className}' holds borrows: it can only be kept in a local, not passed, returned or stored yet`);
                this.keep(node, dependencies.owners);
            }
            return className ? { from: 'new', className, dependencies } : undefined;
        }
        if (node['type'] === 'ternary')
        {
            this.read(node['first']);
            this.either(() => this.value(node['second']), () => this.value(node['third']));
            return undefined;
        }
        if (node['type'] === 'binary' && logical.has(node['operator']))
        {
            this.value(node['left']);
            this.either(() => this.value(node['right']), () => { });
            return undefined;
        }
        this.evaluate(node);
        return undefined;
    }

    /** an expression that only looks at the object: a condition, a comparison */
    private read(node: Node | undefined): void
    {
        if (!node)
            return;
        if (this.localOf(node))
            this.touch(node, 'read');
        else if (node['type'] === 'call')
            this.call(node);
        else
            this.evaluate(node);
    }

    private evaluate(node: Node | undefined): void
    {
        if (!node)
            return;
        const local = this.localOf(node);
        // a use this analysis does not know: the pointer may be kept
        if (local)
            return this.escape(node, local);

        if (isFunction(node))
        {
            // a closure captures the pointer and may outlive the scope, whatever it does with it
            visit(node['body'], inner =>
            {
                const captured = this.localOf(inner);
                if (captured)
                    this.escape(inner, captured);
            });
            return;
        }

        if (this.borrowField(node))
        {
            // an unknown use of what a field borrows
            const reference = this.borrowOf(node);
            if (reference)
                this.keep(node, reference.owners);
            return;
        }

        switch (node['type'])
        {
            case 'member': {
                const target = this.localOf(node['source']);
                const member = node['member'];
                if (target)
                {
                    const field = member?.value ?? member?.name;
                    this.touch(node['source'], 'read');
                    // an owner: anything but a scalar field can hand a pointer on. A reference: only a method can hand on the object
                    if (!target.ref && !target.info.scalarFields.has(field))
                        target.escapes = true;
                    if (target.ref && !target.info.fields.has(field))
                        this.keep(node['source'], this.state?.loans.get(node['source']['name'])?.owners ?? []);
                }
                else if (this.borrowField(node['source']))
                    // reading through a borrow field: only a method could hand the object on
                    {
                        const reference = this.borrowOf(node['source']);
                        if (reference && !this.classes.get(reference.className)!.fields.has(member?.value ?? member?.name))
                            this.keep(node, reference.owners);
                    }
                else if (this.returnsBorrow(node['source']))
                {
                    const result = this.call(node['source']);
                    // reading a field of the result is fine, a method of it may keep it
                    if (result && !this.classes.get(result.className)!.fields.has(memberName(member)))
                        this.keep(node, result.owners);
                }
                else
                    this.evaluate(node['source']);
                if (member?.type !== 'const')
                    this.evaluate(member);
                return;
            }
            case 'call': {
                const result = this.call(node);
                if (result)
                    this.keep(node, result.owners);
                return;
            }
            case 'instantiate': {
                const { dependencies } = this.construct(node);
                if (dependencies)
                    this.keep(node, dependencies.owners);
                return;
            }
            case 'new':
                // an array or object literal: each entry is `{ source: value, member: index or key }`
                for (const entry of node['init'] as Node[])
                    this.value(entry['source']);
                return;
            case 'assign':
                return this.assign(node);
            case 'binary': {
                if (node['operator'] === '=')
                    return this.assign(node);
                if (logical.has(node['operator']))
                {
                    this.read(node['left']);
                    this.either(() => this.read(node['right']), () => { });
                    return;
                }
                if (comparisons.has(node['operator']))
                {
                    this.read(node['left']);
                    this.read(node['right']);
                    return;
                }
                break;
            }
            case 'ternary':
                this.read(node['first']);
                this.either(() => this.evaluate(node['second']), () => this.evaluate(node['third']));
                return;
            case 'unary': {
                const operator = node['operator'];
                if (operator === 'move')
                {
                    this.value(node['operand']);
                    return;
                }
                if (operator === '!' || operator === 'typeof')
                    return this.read(node['operand']);
                if (operator === 'drop' && this.localOf(node['operand']))
                    this.report(`'drop ${node['operand'].name}' has no value: it must be a statement of its own`, node['loc']);
                if (lendingOperators.has(operator))
                    return this.evaluate(node['operand']);
                break;
            }
        }
        for (const child of childrenOf(node))
            this.evaluate(child);
    }

    private assign(node: Node): void
    {
        const target = node['left'];
        const local = this.localOf(target);
        if (isIdentifier(target) && this.bindReference(target['name'], node, node['right']))
            return;
        if (local)
        {
            if (local.ref)
                this.error(node, `'${target['name']}' is a borrow: it can only be assigned another borrow`);
            const origin = this.value(node['right'], !local.ref);
            const dependencies = this.dependenciesOf(origin);
            this.addOrigin(local, origin);
            this.access(target['name'], 'changed', target);
            this.assignments.push({ node, name: target['name'] });
            this.state?.moved.set(target['name'], undefined);
            if (dependencies)
                this.setLoan(target['name'], dependencies);
            return;
        }
        const field = thisField(target);
        const stored = field === undefined ? undefined : this.constructedClass?.borrowFields.get(field);
        if (stored)
            return this.storeBorrow(node, field!, stored.exclusive);
        if (target?.type === 'member' && this.borrowField(target))
            this.error(target, 'A borrow field is only set by the constructor');
        // the value first: it may read what is written
        this.value(node['right']);
        // `a.x = v` writes through `a`, which must still be there
        const root = target?.type === 'member' ? rootOf(target) : undefined;
        const written = root && this.localOf(root);
        if (root && this.returnsBorrow(root))
        {
            const name = this.calleeOf(root)!.fn['name'];
            if (this.call(root)?.exclusive === false)
                this.error(root, `Cannot write through the readonly borrow returned by '${name}'`);
            return;
        }
        // writing past a borrow field goes into what it borrows
        for (let step = target?.type === 'member' ? target.source : undefined; step?.type === 'member'; step = step.source)
            if (this.borrowField(step))
            {
                const reference = this.borrowOf(step);
                if (!reference?.exclusive)
                {
                    this.needsExclusive(reference?.owners);
                    this.error(root!, 'Cannot write through a readonly borrow field');
                }
                return;
            }
        if (!written)
            return this.evaluate(target);
        const loan = this.state?.loans.get(root!['name']);
        if (written.ref && loan?.exclusive === false)
        {
            this.needsExclusive(loan.owners);
            this.error(root!, `Cannot write through the readonly borrow '${root!['name']}'`);
        }
        this.touch(root!, 'changed');
    }

    /** `this.field = parameter` in a constructor: the new value may keep what its borrow parameters point to */
    private storeBorrow(node: Node, field: string, exclusive: boolean): void
    {
        const reference = this.borrowOf(node['right']);
        if (!reference)
        {
            this.value(node['right']);
            this.error(node, `The borrow field '${field}' needs a borrow`);
            return;
        }
        if (exclusive && !reference.exclusive)
            this.error(node, `The borrow field '${field}' needs an exclusive borrow, not a readonly one`);
        for (const owner of reference.owners)
            if (!owner.startsWith('@'))
                this.error(node, `The borrow field '${field}' would borrow the local '${owner}'`);
    }

    private addOrigin(local: Local, origin: Origin): void
    {
        if (origin?.from === 'local')
            local.origins.add(origin.name);
        else if (origin?.from !== 'new')
            local.unknownOrigin = true;
    }

    // --- control flow ---

    private fork(state: State | undefined): State | undefined
    {
        return state && { moved: new Map(state.moved), loans: new Map(state.loans) };
    }

    private join(left: State | undefined, right: State | undefined): State | undefined
    {
        if (!left || !right)
            return left ?? right;
        const result = this.fork(left)!;
        for (const [name, moved] of right.moved)
            result.moved.set(name, result.moved.get(name) ?? moved);
        for (const [name, loan] of right.loans)
        {
            const other = result.loans.get(name);
            result.loans.set(name, !other ? loan : { owners: union([other.owners, loan.owners]), parents: union([other.parents, loan.parents]), exclusive: other.exclusive, dead: other.dead ?? loan.dead });
        }
        return result;
    }

    private either(first: () => unknown, second: () => unknown): void
    {
        const before = this.fork(this.state);
        first();
        const afterFirst = this.state;
        this.state = before;
        second();
        this.state = this.join(afterFirst, this.state);
    }

    private same(left: State | undefined, right: State | undefined): boolean
    {
        // joins only add moves, owners and invalidations
        const summary = (state: State | undefined) => state && [
            ...[...state.moved].filter(([, moved]) => moved).map(([name]) => name).sort(),
            ...[...state.loans].map(([name, loan]) => `${name}:${[...loan.owners].sort()}:${[...loan.parents ?? []].sort()}:${!!loan.dead}`).sort(),
        ].join();
        return summary(left) === summary(right);
    }

    /** runs `iteration` until the state at the head of the loop is stable; it returns the state when the loop exits */
    private loop(iteration: (jumps: Jumps) => State | undefined): void
    {
        let head = this.state;
        while (true)
        {
            const jumps: Jumps = { breaks: [], continues: [], depth: this.scopes.length };
            this.state = this.fork(head);
            this.jumps.push(jumps);
            let exit = iteration(jumps);
            this.jumps.pop();
            const next = this.join(head, this.state);
            if (this.same(head, next))
            {
                for (const state of jumps.breaks)
                    exit = this.join(exit, state);
                this.state = exit;
                return;
            }
            head = next;
        }
    }

    private statements(statements: Node[]): void
    {
        for (const statement of statements)
            this.statement(statement);
    }

    private statement(statement: Node | undefined): void
    {
        if (!statement || !this.state)
            return;
        switch (statement['statementKind'])
        {
            case 'block': {
                const declared: string[] = [];
                this.scopes.push(declared);
                for (const child of statement['statements'] as Node[])
                {
                    this.statement(child);
                    if (child['statementKind'] === 'variable-declaration' && this.locals.has(child['name']))
                        declared.push(child['name']);
                }
                this.leave(this.scopes.length - 1, statement);
                this.scopes.pop();
                for (const name of declared)
                    this.state?.loans.delete(name);
                return;
            }
            case 'variable-declaration':
                return this.declaration(statement);
            case 'expression': {
                const expression = statement['expression'];
                if (expression.type === 'unary' && expression.operator === 'drop')
                {
                    const local = this.localOf(expression.operand);
                    if (local)
                    {
                        this.take(expression.operand, local, 'drop', true);
                        return;
                    }
                }
                return this.read(expression);
            }
            case 'if':
                this.read(statement['condition']);
                return this.either(() => this.statement(statement['thenBranch']), () => this.statement(statement['elseBranch']));
            case 'while':
                return this.loop(jumps =>
                {
                    this.read(statement['condition']);
                    const exit = this.fork(this.state);
                    this.statement(statement['body']);
                    for (const state of jumps.continues)
                        this.state = this.join(this.state, state);
                    return exit;
                });
            case 'do-while':
                return this.loop(jumps =>
                {
                    this.statement(statement['body']);
                    for (const state of jumps.continues)
                        this.state = this.join(this.state, state);
                    this.read(statement['condition']);
                    return this.fork(this.state);
                });
            case 'for': {
                const initializer = statement['initializer'];
                if (initializer?.statementKind)
                    this.statement(initializer);
                else
                    this.read(initializer);
                this.read(statement['object'] ?? statement['iterable']);
                return this.loop(jumps =>
                {
                    this.read(statement['condition']);
                    const exit = this.fork(this.state);
                    this.statement(statement['body']);
                    for (const state of jumps.continues)
                        this.state = this.join(this.state, state);
                    if (this.state)
                        this.read(statement['increment']);
                    return exit;
                });
            }
            case 'switch': {
                this.read(statement['expression']);
                const entry = this.state;
                // `continue` belongs to the enclosing loop
                const jumps: Jumps = { breaks: [], continues: this.jumps.at(-1)?.continues ?? [], depth: this.scopes.length };
                this.jumps.push(jumps);
                let fallThrough: State | undefined;
                const clauses: Node[][] = (statement['cases'] as Node[]).map(clause => clause['body']);
                if (statement['defaultCase'])
                    clauses.push(statement['defaultCase']);
                for (const body of clauses)
                {
                    this.state = this.join(this.fork(entry), fallThrough);
                    this.statements(body);
                    fallThrough = this.state;
                }
                this.jumps.pop();
                let exit = this.join(fallThrough, statement['defaultCase'] ? undefined : entry);
                for (const state of jumps.breaks)
                    exit = this.join(exit, state);
                this.state = exit;
                return;
            }
            case 'break':
            case 'continue': {
                const jumps = this.jumps.at(-1);
                if (jumps)
                {
                    this.leave(jumps.depth, statement);
                    jumps[statement['statementKind'] === 'break' ? 'breaks' : 'continues'].push(this.state);
                }
                this.state = undefined;
                return;
            }
            case 'return':
            case 'throw': {
                const returned = statement['value'];
                if (statement['statementKind'] === 'return' && this.fn['returnBorrow'])
                    this.returnReference(statement);
                else
                {
                    if (returned && this.isReference(returned) && !this.localOf(returned)?.info.copy)
                        this.error(returned, `Returning a borrow needs a 'borrow' return type`);
                    this.value(returned ?? statement['expression']);
                }
                this.state = undefined;
                return;
            }
            case 'try': {
                const before = this.fork(this.state);
                this.statement(statement['body']);
                const afterBody = this.state;
                // the exception may come before or after any move of the body
                this.state = this.join(before, this.fork(afterBody));
                this.statement(statement['catchBody']);
                this.state = this.join(afterBody, this.state);
                return this.statement(statement['finallyBody']);
            }
            default:
                return this.evaluate(statement);
        }
    }

    /** the locals of the blocks from `depth` inwards are released here: references to them end */
    private leave(depth: number, statement: Node): void
    {
        for (const scope of this.scopes.slice(depth))
            for (const name of scope)
                if (!this.locals.get(name)!.ref)
                    this.access(name, 'released at the end of its scope', statement);
    }

    /** what a value taken into a local borrows: from `new`, or moved along with another local */
    private dependenciesOf(origin: Origin): Loan | undefined
    {
        if (origin?.from === 'new')
            return origin.dependencies;
        const loan = origin?.from === 'local' && this.holdsBorrows(this.locals.get(origin.name)) ? this.state?.loans.get(origin.name) : undefined;
        return loan && { owners: loan.owners, parents: loan.parents, exclusive: loan.exclusive };
    }

    private declaration(statement: Node): void
    {
        const initializer = statement['initializer'];
        const name = statement['name'];
        if (typeof name === 'string' && this.bindReference(name, statement, initializer))
            return;
        const origin = this.value(initializer, true);
        const dependencies = this.dependenciesOf(origin);
        const className = origin?.from === 'new' ? origin.className
            : origin?.from === 'local' ? this.locals.get(origin.name)!.className
                : this.classNameOf(statement['declaredType']);
        if (!className)
            return;
        const local = this.declare(name, className);
        if (!local)
        {
            if (dependencies)
                this.keep(statement, dependencies.owners);
            return;
        }
        if (dependencies)
            this.setLoan(name, dependencies);
        local.declaration = statement;
        this.addOrigin(local, origin);
    }

    // --- result ---

    /** the locals this function may release */
    private releasable(): Set<string>
    {
        const result = new Set([...this.locals].filter(([, local]) => local.declaration && !local.ref && !local.escapes && !local.unknownOrigin).map(([name]) => name));
        // moved from a local that may be shared: shared as well. A copy is a new instance whatever it was copied from.
        let changed = true;
        while (changed)
        {
            changed = false;
            for (const name of result)
                for (const origin of this.locals.get(name)!.origins)
                    if (!this.locals.get(origin)!.info.copy && !result.has(origin))
                        changed = result.delete(name) || changed;
        }
        return result;
    }

    private mark(): void
    {
        const releasable = this.releasable();
        for (const name of releasable)
            this.locals.get(name)!.declaration!['ownershipDrop'] = true;
        for (const { node, name, use } of this.uses)
            // a copy is part of the meaning; the others only matter for a local that gets released
            if (use === 'copy' || releasable.has(name))
                node['ownershipUse'] = use;
        for (const { node, name } of this.assignments)
            if (releasable.has(name))
                node['ownershipRelease'] = name;
    }
}
