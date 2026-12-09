import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (extra: string, body: string): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('library gaps found compiling the compiler', () =>
{
    it('Array.from copies an array, takes the values of a Set, maps', () =>
    {
        const out = runProgram(program('', `
    const s = new Set<number>();
    s.add(3); s.add(4);
    const a = Array.from(s);
    const b = Array.from(s, x => x * 2);
    const c = Array.from([1, 2, 3]);
    puts((a.length + b[1] + c[2]).toString());`));
        assert.equal(out, '13\n');
    });

    it('WeakMap is the runtime Map', () =>
    {
        const out = runProgram(program(`class K { a: number; constructor() { this.a = 1; } }`, `
    const ids = new WeakMap<object, number>();
    const k = new K();
    ids.set(k, 7);
    const v = ids.get(k);
    puts(v.toString());`));
        assert.equal(out, '7\n');
    });

    it('string methods with a regex: matchAll, split, replace (with $&), search', () =>
    {
        const out = runProgram(program('', `
    const text = "import a from 'x'; import 'y';";
    const all = text.matchAll(/import\\s+(?:[^'";]+?\\s+from\\s+)?['"]([^'"]+)['"]/g);
    puts(all.length.toString());
    puts(all[1][1]);
    puts("a  b   c".split(/\\s+/).length.toString());
    puts("a-b-c".replace(/-/g, "+$&+"));
    puts("a-b-c".replace(/-/, "_"));
    puts("xyz".search(/z/).toString());`));
        assert.equal(out, '2\ny\n3\na+-+b+-+c\na_b-c\n2\n');
    });

    it('regex: a quantified atom after an earlier quantifier (a\\s*z?b)', () =>
    {
        const out = runProgram(program('', `
    puts("ab".search(/a\\s*z?b/).toString());
    puts("a b".search(/a\\s+z?b/).toString());`));
        assert.equal(out, '0\n0\n');
    });

    it('Set.union, Array.entries() with destructuring', () =>
    {
        const out = runProgram(program('', `
    const a = new Set<number>(); a.add(1); a.add(2);
    const b = new Set<number>(); b.add(2); b.add(3);
    puts(Array.from(a.union(b)).length.toString());
    const xs = ["x", "y"];
    for (const [i, v] of xs.entries())
        puts(i.toString() + v);`));
        assert.equal(out, '3\n0x\n1y\n');
    });

    it('a template literal starting with ${x} is a string (no number + number)', () =>
    {
        const out = runProgram(program('', `
    const a = 1; const b = 2;
    puts(\`\${a}\${b}\`);`));
        assert.equal(out, '12\n');
    });

    it('Record<string, V> indexing and a string + any/number operand', () =>
    {
        const out = runProgram(program(`const escapes: Record<string, string> = { n: 'N' };`, `
    let result = '';
    const next = 'n';
    result += escapes[next];
    result += 1;
    puts(result);`));
        assert.equal(out, 'N1\n');
    });

    it('typeof narrowing through a named union alias', () =>
    {
        const out = runProgram(program(`type Name = 'a' | 'b';
interface Config { name: Name; enabled?: boolean }
function toConfig(phase: Name | Config): Config
{
    return typeof phase === 'string' ? { name: phase, enabled: true } : { ...phase, enabled: phase.enabled ?? true };
}`, `    puts(toConfig('a').name);`));
        assert.equal(out, 'a\n');
    });

    it('console.log joins its arguments (rest parameters of a plain method)', () =>
    {
        const out = runProgram(program('', `
    console.log("hello", 42);
    console.log("a", true, "b");`));
        assert.equal(out, 'hello 42\na true b\n');
    });

    it('a method called on a union of plain classes dispatches on the object', () =>
    {
        const out = runProgram(program(`class A<T> { constructor(public readonly v: T) { } toString(): string { return "a"; } }
class B<T> { constructor(public readonly v: T) { } toString(): string { return "b"; } }
type X<T> = A<T> | B<T>;
class M<T = any>
{
    constructor(public readonly source: X<T>, public readonly member: X<T>) { }
    public toString(): string { return this.source.toString() + '.' + this.member.toString(); }
}`, `    puts(new M<number>(new A<number>(1), new B<number>(2)).toString());`));
        assert.equal(out, 'a.b\n');
    });

    it('void x is undefined; return void 0 in a void function', () =>
    {
        const out = runProgram(program(`class C { finalize(): void { return void 0; } }`, `
    new C().finalize();
    puts("ok");`));
        assert.equal(out, 'ok\n');
    });

    it('x.constructor.name is the class name', () =>
    {
        const out = runProgram(program(`class X { a: number; constructor() { this.a = 1; } }`, `
    const x = new X();
    puts("c:");
    puts(x.constructor.name);`));
        assert.equal(out, 'c:\nX\n');
    });

    it('"x" + anyValue prints the box (number and string)', () =>
    {
        const out = runProgram(program(`function show(o: any): string { let r = 'a'; r += o; return r; }`, `
    puts(show(5));
    puts(show("s"));`));
        assert.equal(out, 'a5\nas\n');
    });

    it('an abstract method is dispatched to the subclass; Extract<Union, {..}> selects a member', () =>
    {
        const out = runProgram(program(`interface A { kind: 'a'; items: string[] }
interface B { kind: 'b'; n: number }
type U = A | B;
abstract class Base<K extends U['kind']>
{
    constructor(public readonly kind: K) { }
    abstract handle(x: Extract<U, { kind: K }>): string;
    run(x: U): string { return this.handle(x as Extract<U, { kind: K }>); }
}
class PA extends Base<'a'>
{
    constructor() { super('a'); }
    handle(x: Extract<U, { kind: 'a' }>): string { return x.items.map(s => s + "!").join(","); }
}`, `    const a: A = { kind: 'a', items: ["x", "y"] };
    puts(new PA().run(a));`));
        assert.equal(out, 'x!,y!\n');
    });

    it('a string enum value is a string (op[0], op.length)', () =>
    {
        const out = runProgram(program(`enum Op { Q = '?:', X = 'xx' }
class T { op: Op; constructor(op: Op) { this.op = op; } show(): string { return this.op[0] + this.op[1] + "!"; } }`, `
    puts(new T(Op.Q).show());`));
        assert.equal(out, '?:!\n');
    });
});
