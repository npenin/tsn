import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('plain classes = ECMAScript objects (runtime)', () =>
{
    it('inheritance with super(...) and inherited field/method', () =>
    {
        const out = runProgram(program(`
    const d = new Dog(7);
    puts(d.age.toString());
    puts(d.double().toString());`, `
class Animal
{
    age: number;
    constructor(age: number) { this.age = age; }
    double(): number { return this.age * 2; }
}
class Dog extends Animal
{
    constructor(age: number) { super(age); }
}`));
        assert.equal(out, '7\n14\n');
    });

    it('method override + virtual dispatch', () =>
    {
        const out = runProgram(program(`
    const a: Animal = new Dog();
    puts(a.speak().toString());
    puts(new Animal().speak().toString());`, `
class Animal { speak(): number { return 1; } }
class Dog extends Animal { speak(): number { return 2; } }`));
        assert.equal(out, '2\n1\n');
    });

    it('getter and setter', () =>
    {
        const out = runProgram(program(`
    const b = new Box();
    b.value = 5;
    puts(b.value.toString());`, `
class Box
{
    _v: number = 0;
    get value(): number { return this._v + 1; }
    set value(x: number) { this._v = x; }
}`));
        assert.equal(out, '6\n');
    });

    it('static members', () =>
    {
        const out = runProgram(program(`
    puts(Util.twice(4).toString());
    puts(Util.base.toString());`, `
class Util
{
    static base: number = 3;
    static twice(x: number): number { return x * 2; }
}`));
        assert.equal(out, '8\n3\n');
    });

    it('generic class', () =>
    {
        const out = runProgram(program(`
    const b = new Box<number>(4);
    puts(b.get().toString());`, `
class Box<T>
{
    v: T;
    constructor(v: T) { this.v = v; }
    get(): T { return this.v; }
}`));
        assert.equal(out, '4\n');
    });

    it('a plain generic boxes T: toString() dispatches on the value (number, string)', () =>
    {
        const out = runProgram(program(`
    puts(new C<number>(42).show());
    puts(new C<string>("hi").show());`, `
class C<T>
{
    constructor(public readonly value: T) { }
    show(): string { return this.value?.toString() ?? 'undefined'; }
}`));
        assert.equal(out, '42\nhi\n');
    });

    it('a generic class instantiated without type arguments binds T from the constructor arguments', () =>
    {
        const out = runProgram(program(`
    const c = new Ctx('emit');
    puts(c.phase);
    const n = new Ctx(5);
    puts(n.phase.toString());`, `
class Ctx<T>
{
    constructor(public phase: T, public readonly extra: number = 0) { }
}`));
        assert.equal(out, 'emit\n5\n');
    });

    it('generic class over a pointer type and a generic function', () =>
    {
        const out = runProgram(program(`
    const b = new Box<string>("hi");
    puts(b.get());
    puts(first<number>(7).toString());`, `
class Box<T>
{
    v: T;
    constructor(v: T) { this.v = v; }
    get(): T { return this.v; }
}
function first<T>(x: T): T { return x; }`));
        assert.equal(out, 'hi\n7\n');
    });

    it('static property write and this-calls dispatch virtually', () =>
    {
        const out = runProgram(program(`
    Counter.count = 5;
    puts(new Dog().run().toString());
    puts(Counter.count.toString());`, `
class Counter { static count: number = 0; }
class Animal
{
    name(): number { return 1; }
    run(): number { Counter.count = Counter.count + 1; return this.name(); }
}
class Dog extends Animal { name(): number { return 2; } }`));
        assert.equal(out, '2\n6\n');
    });

    it('accessors are inherited', () =>
    {
        const out = runProgram(program(`
    const d = new Child();
    d.size = 4;
    puts(d.size.toString());`, `
class Base
{
    _n: number = 0;
    get size(): number { return this._n * 2; }
    set size(v: number) { this._n = v; }
}
class Child extends Base { }`));
        assert.equal(out, '8\n');
    });

    it('instanceof walks the prototype chain', () =>
    {
        const out = runProgram(program(`
    const d = new Dog();
    const a = new Animal();
    puts(d instanceof Animal ? "1" : "0");
    puts(d instanceof Dog ? "1" : "0");
    puts(a instanceof Dog ? "1" : "0");`, `
class Animal { }
class Dog extends Animal { }`));
        assert.equal(out, '1\n1\n0\n');
    });

    it('instances are objects: methods live on the prototype, fields on the instance', () =>
    {
        const out = runProgram(program(`
    const a = new Item();
    const b = new Item();
    a.n = 5;
    puts(a.n.toString());
    puts(b.n.toString());
    puts(a.twice().toString());`, `
class Item
{
    n: number = 1;
    twice(): number { return this.n * 2; }
}`));
        assert.equal(out, '5\n1\n10\n');
    });

    it('super.method() calls the base implementation', () =>
    {
        const out = runProgram(program(`
    puts(new Dog().speak().toString());
    puts(new Animal().speak().toString());`, `
class Animal { speak(): number { return 1; } }
class Dog extends Animal { speak(): number { return super.speak() + 10; } }`));
        assert.equal(out, '11\n1\n');
    });
});
