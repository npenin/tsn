/**
 * `function*` as a state machine. Each generator gets a class (`__Gen_name`, not generic: its element type is written in)
 * and its function becomes:
 *
 *     let __state = 0; let <locals alive across a yield>;
 *     return new __Gen_name((__self) => { __dispatch: while (true) { if (__state === 0) {..} .. return false; } });
 *
 * The step closure runs from the current state to the next `yield`, stores the value and answers true. Statements that
 * do not contain a `yield` are kept as written; those that do are cut into states.
 * Runs after type inference (the hoisted locals need their types) and before the backend infers types again.
 */
import { Parser, ParseContext, StringCursor } from '../../parser/parser.js';
import type { CompilationOptions } from '../types.js';
import { generatorClassName } from '../semantic/plugins/type-inference/generator.js';

type Node = Record<string, any>;
type Types = { getType(node: unknown): any };

export class GeneratorLoweringError extends Error
{
    constructor(message: string, public readonly node: Node) { super(message); }
}

/** parses the statements of a template with the compilation's own parser (registered with the loader) */
function parse(options: CompilationOptions<any>, text: string): Node[]
{
    const registered: unknown[] = options.loader.phasedRegistries.parse?.pluginList() ?? [];
    const parser = registered.find(plugin => plugin instanceof Parser) as Parser<any> | undefined;
    if (!parser)
        throw new Error('No parser to read the generator templates with');
    const context = new ParseContext('<generator template>');
    const result = parser.parseProgram(new StringCursor(text), context);
    if (!result.success || !result.output)
        throw new Error(`Invalid generator template: ${text}: ${context.diagnostics.map(diagnostic => diagnostic.message).join('; ')}`);
    return (result.output as unknown as { statements: Node[] }).statements;
}

/** replaces, anywhere under `root`, the objects `match` recognizes */
function substitute(root: unknown, match: (node: Node) => unknown, seen = new Set<unknown>()): void
{
    if (!root || typeof root !== 'object' || seen.has(root))
        return;
    seen.add(root);
    // the members of an object type are a `Map`
    if (root instanceof Map)
    {
        for (const [key, value] of root)
        {
            const replacement = match(value as Node);
            if (replacement !== undefined)
                root.set(key, replacement);
            else
                substitute(value, match, seen);
        }
        return;
    }
    const record = root as Node;
    for (const key of Object.keys(record))
    {
        const value = record[key];
        if (!value || typeof value !== 'object')
            continue;
        const replacement = match(value as Node);
        if (replacement !== undefined)
            record[key] = replacement;
        else
            substitute(value, match, seen);
    }
}

/** one statement from a template, `__E` standing for `expression` and `__N` for the name `name` */
function statement(options: CompilationOptions<any>, text: string, expression?: unknown, name?: string): Node
{
    const holder = { statements: parse(options, text) };
    substitute(holder, node => node.type === 'param' && node.name === '__E' ? expression
        : node.type === 'param' && node.name === '__N' ? Object.assign(node, { name }) : undefined);
    return holder.statements[0]!;
}

const children = (node: Node): unknown[] => Object.values(node);

/** does `node` contain a `yield` of this function (not of a function nested in it)? */
function yields(node: unknown): boolean
{
    if (Array.isArray(node))
        return node.some(yields);
    if (!node || typeof node !== 'object')
        return false;
    const record = node as Node;
    if (record['statementKind'] === 'yield')
        return true;
    if (record['type'] === 'function-declaration' || !record['statementKind'] && !Array.isArray(record['body']))
        return false;
    return children(record).some(yields);
}

interface Loop
{
    label: string | undefined;
    breakTo: number;
    continueTo: number;
}

class StateMachine
{
    private readonly states: Node[][] = [[]];
    /** the state being written; -1 after a jump (what follows cannot run) */
    private current = 0;
    private temporaries = 0;
    private readonly loops: Loop[] = [];
    readonly locals = new Map<string, unknown>();

    constructor(private readonly options: CompilationOptions<any>, private readonly types: Types) { }

    private add(...statements: Node[]): void
    {
        if (this.current >= 0)
            this.states[this.current]!.push(...statements);
    }

    private newState(): number
    {
        return this.states.push([]) - 1;
    }

    private jump(state: number): Node
    {
        return statement(this.options, `{ __state = ${state}; continue __dispatch; }`);
    }

    private goto(state: number): void
    {
        this.add(this.jump(state));
        this.current = -1;
    }

    private finish(): Node
    {
        return statement(this.options, '{ __state = -1; return false; }');
    }

    /** `if (<condition>) goto then; else goto otherwise;` (no condition: always `then`) */
    private branch(condition: unknown, then: number, otherwise: number): void
    {
        if (condition === undefined)
            return this.goto(then);
        this.add(statement(this.options, `if (__E) { __state = ${then}; continue __dispatch; } else { __state = ${otherwise}; continue __dispatch; }`, condition));
        this.current = -1;
    }

    private hoist(name: string, type: any, node: Node): void
    {
        if (!type)
            throw new GeneratorLoweringError(`Cannot tell the type of '${name}', which has to live across 'yield'`, node);
        const known = this.locals.get(name) as any;
        if (known && known !== type && (known.kind !== type.kind || known.name !== type.name))
            throw new GeneratorLoweringError(`A generator cannot yet declare '${name}' twice with different types`, node);
        this.locals.set(name, type);
    }

    private assign(name: string, value: unknown): Node
    {
        return statement(this.options, '__N = __E;', value, name);
    }

    private declare(node: Node): void
    {
        let type = this.types.getType(node);
        if (type?.kind === 'literal')
            type = type.parent;
        this.hoist(node['name'], node['declaredType'] ?? type, node);
        if (node['initializer'])
            this.add(this.assign(node['name'], node['initializer']));
    }

    /** a statement without `yield`, kept as it is except for the jumps that leave the states */
    private keep(node: Node, nested: { loop: boolean; breakable: boolean; labels: string[] }): Node
    {
        const kind = node['statementKind'];
        if (kind === 'return')
            return this.finish();
        if (kind === 'break' || kind === 'continue')
        {
            const label = node['label'] as string | undefined;
            if (label !== undefined ? nested.labels.includes(label) : kind === 'break' ? nested.breakable : nested.loop)
                return node;
            const target = label === undefined ? this.loops.at(-1) : this.loops.findLast(loop => loop.label === label);
            return target ? this.jump(kind === 'break' ? target.breakTo : target.continueTo) : node;
        }
        const isLoop = kind === 'for' || kind === 'while' || kind === 'do-while';
        const inside = {
            loop: nested.loop || isLoop,
            breakable: nested.breakable || isLoop || kind === 'switch',
            labels: node['label'] ? [...nested.labels, node['label']] : nested.labels,
        };
        const visit = (value: unknown): unknown =>
        {
            if (Array.isArray(value))
                return value.map(visit);
            if (!value || typeof value !== 'object')
                return value;
            const record = value as Node;
            if (record['statementKind'])
                return this.keep(record, inside);
            // the cases of a `switch` and the `catch` clause are not statements but hold some
            if (record['statements'] || record['consequent'] || record['body'] && !record['type'])
                for (const key of Object.keys(record))
                    record[key] = visit(record[key]);
            return record;
        };
        if (kind !== 'expression')
            for (const key of Object.keys(node))
                if (key !== 'loc')
                    node[key] = visit(node[key]);
        return node;
    }

    write(node: Node): void
    {
        const kind = node['statementKind'];
        if (kind === 'variable-declaration')
            return this.declare(node);
        if (kind === 'block')
        {
            for (const child of node['statements'])
                this.write(child);
            return;
        }
        if (kind === 'break' || kind === 'continue' || kind === 'return')
        {
            this.add(this.keep(node, { loop: false, breakable: false, labels: [] }));
            this.current = -1;
            return;
        }
        if (!yields(node))
            return this.add(this.keep(node, { loop: false, breakable: false, labels: [] }));

        switch (kind)
        {
            case 'yield':
                {
                    const resume = this.newState();
                    this.add(statement(this.options, '__self.value = __E;', node['value']), statement(this.options, `{ __state = ${resume}; return true; }`));
                    this.current = resume;
                    return;
                }
            case 'if':
                {
                    const then = this.newState(), otherwise = this.newState(), after = this.newState();
                    this.branch(node['condition'], then, otherwise);
                    for (const [state, body] of [[then, node['thenBranch']], [otherwise, node['elseBranch']]] as [number, Node | undefined][])
                    {
                        this.current = state;
                        if (body)
                            this.write(body);
                        this.goto(after);
                    }
                    this.current = after;
                    return;
                }
            case 'while':
            case 'do-while':
                {
                    const test = this.newState(), body = this.newState(), after = this.newState();
                    this.goto(kind === 'while' ? test : body);
                    this.current = test;
                    this.branch(node['condition'], body, after);
                    this.loop(node, body, { breakTo: after, continueTo: test }, test);
                    this.current = after;
                    return;
                }
            case 'for':
                return node['loopType'] === 'of' || node['loopType'] === 'for-of' ? this.forOf(node) : this.forLoop(node);
            default:
                throw new GeneratorLoweringError(`'yield' inside '${kind}' is not supported yet`, node);
        }
    }

    /** the body of a loop, in state `body`, going to `next` when it completes */
    private loop(node: Node, body: number, targets: { breakTo: number; continueTo: number }, next: number): void
    {
        this.loops.push({ label: node['label'], ...targets });
        this.current = body;
        this.write(node['body']);
        this.goto(next);
        this.loops.pop();
    }

    private forLoop(node: Node): void
    {
        if (node['initializer'])
            this.write(node['initializer']);
        const test = this.newState(), body = this.newState(), increment = this.newState(), after = this.newState();
        this.goto(test);
        this.current = test;
        this.branch(node['condition'], body, after);
        this.loop(node, body, { breakTo: after, continueTo: increment }, increment);
        this.current = increment;
        if (node['increment'])
            this.add(statement(this.options, '__E;', node['increment']));
        this.goto(test);
        this.current = after;
    }

    private forOf(node: Node): void
    {
        const iterable = node['iterable'];
        const iterableType = this.types.getType(iterable);
        const element = node['elementType'];
        const name = node['variable'] as string;
        const id = this.temporaries++;
        this.hoist(name, element, node);
        const iterator = iterableType?.kind === 'class' && iterableType.native === false ? iterableType.instanceType.properties.get('__iterator')?.type : undefined;
        const source = `__source${id}`, index = `__index${id}`;
        this.hoist(source, iterator?.returnType ?? iterableType, node);
        const test = this.newState(), body = this.newState(), increment = this.newState(), after = this.newState();
        if (iterator)
            this.add(statement(this.options, `${source} = __E.__iterator();`, iterable));
        else
        {
            this.hoist(index, { kind: 'primitive', name: 'number' }, node);
            this.add(this.assign(source, iterable), statement(this.options, `${index} = 0;`));
        }
        this.goto(test);
        this.current = test;
        if (iterator)
            this.add(
                statement(this.options, `const __result${id} = ${source}.next();`),
                statement(this.options, `if (__result${id}.done) { __state = ${after}; continue __dispatch; }`),
                statement(this.options, `${name} = __result${id}.value;`),
                this.jump(body));
        else
            this.add(
                statement(this.options, `if (${index} >= ${source}.length) { __state = ${after}; continue __dispatch; }`),
                statement(this.options, `${name} = ${source}[${index}];`),
                this.jump(body));
        this.current = -1;
        this.loop(node, body, { breakTo: after, continueTo: increment }, increment);
        this.current = increment;
        if (!iterator)
            this.add(statement(this.options, `${index} = ${index} + 1;`));
        this.goto(test);
        this.current = after;
    }

    dispatch(): Node[]
    {
        this.add(this.finish());
        return this.states.map((body, state) =>
        {
            const test = statement(this.options, `if (__state === ${state}) { }`);
            test['thenBranch'].statements.push(...body);
            return test;
        });
    }
}

/** replaces the expression statement `marker;` found under `root` by `statements` */
function fill(root: unknown, marker: string, statements: Node[], seen = new Set<unknown>()): void
{
    if (!root || typeof root !== 'object' || seen.has(root))
        return;
    seen.add(root);
    if (Array.isArray(root))
    {
        const index = root.findIndex(node => node?.statementKind === 'expression' && node.expression?.name === marker);
        if (index >= 0)
            root.splice(index, 1, ...statements);
    }
    for (const value of Object.values(root as Node))
        fill(value, marker, statements, seen);
}

const named = (name: string, type: unknown) => (node: Node): unknown => node['kind'] === 'typeRef' && node['name'] === name ? type : undefined;

/**
 * The class of the generator `functionName`. It is built (and inferred, so that it is a registered class like any
 * other) while the generator is typed; the lowering only has to put it in the module.
 */
export function generatorClass(options: CompilationOptions<any>, functionName: string, element: unknown): Node
{
    const className = generatorClassName(functionName);
    const [declaration] = parse(options, `class ${className} {
        value: __Y;
        __step: (self: ${className}) => boolean;
        __done: boolean;
        constructor(step: (self: ${className}) => boolean) { this.__step = step; this.__done = false; }
        __iterator(): ${className} { return this; }
        next(): { done: boolean; value: __Y } { if (!this.__done) { this.__done = !this.__step(this); } return { done: this.__done, value: this.value }; }
    }`);
    substitute(declaration, named('__Y', element));
    return declaration!;
}

/** rewrites the body of the generator `fn`, whose body was just inferred (`types` knows its locals), in place */
export function lowerGenerator(fn: Node, options: CompilationOptions<any>, types: Types): void
{
    const className = generatorClassName(fn['name']);
    const machine = new StateMachine(options, types);
    for (const child of fn['body'].statements)
        machine.write(child);
    const states = machine.dispatch();

    const body = parse(options, `function __template(): void {
        let __state = 0;
        __HOIST;
        return new ${className}((__self: ${className}): boolean => {
            __dispatch: while (true) { __STATES; return false; }
            return false;
        });
    }`)[0]!;
    const template = (body['expression'] ?? body)['body'];
    const hoisted = [...machine.locals].map(([name, type]) =>
    {
        const local = statement(options, 'let __local: __T;');
        Object.assign(local, { name, declaredType: type });
        return local;
    });
    fill(template, '__HOIST', hoisted);
    fill(template, '__STATES', states);

    fn['body'] = template;
    fn['returnType'] = { kind: 'typeRef', name: className, typeArgs: [] };
    delete fn['isGenerator'];
}

/** puts the class of each (already rewritten) top-level generator of a module before it */
export function addGeneratorClasses(program: Node): void
{
    const statements = program['statements'] as Node[];
    for (let index = 0; index < statements.length; index++)
    {
        const top = statements[index]!;
        const inner = top['statementKind'] === 'export-declaration' ? top['declaration'] : top;
        const fn = inner?.['statementKind'] === 'expression' ? inner['expression'] : inner;
        if (fn?.['type'] === 'function-declaration' && fn['generatorClass'])
        {
            statements.splice(index++, 0, fn['generatorClass']);
            delete fn['generatorClass'];
        }
    }
}
