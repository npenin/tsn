import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('native classes (runtime)', () =>
{
    it('inheritance with super(...) and inherited field/method', () =>
    {
        const out = runProgram(program(`
    const d = new Dog(7);
    puts(d.age.toString());
    puts(d.double().toString());`, `
native class Animal
{
    age: number;
    constructor(age: number) { this.age = age; }
    double(): number { return this.age * 2; }
}
native class Dog extends Animal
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
native class Animal { speak(): number { return 1; } }
native class Dog extends Animal { speak(): number { return 2; } }`));
        assert.equal(out, '2\n1\n');
    });

    it('getter and setter', () =>
    {
        const out = runProgram(program(`
    const b = new Box();
    b.value = 5;
    puts(b.value.toString());`, `
native class Box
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
native class Util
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
native class Box<T>
{
    v: T;
    constructor(v: T) { this.v = v; }
    get(): T { return this.v; }
}`));
        assert.equal(out, '4\n');
    });

    it('generic class over a pointer type and a generic function', () =>
    {
        const out = runProgram(program(`
    const b = new Box<string>("hi");
    puts(b.get());
    puts(first<number>(7).toString());`, `
native class Box<T>
{
    v: T;
    constructor(v: T) { this.v = v; }
    get(): T { return this.v; }
}
function first<T>(x: T): T { return x; }`));
        assert.equal(out, 'hi\n7\n');
    });

    it('generic class is monomorphized per type argument (members of T resolve)', () =>
    {
        const out = runProgram(program(`
    const a: Box<number> = new Box<number>(4);
    const b = new Holder<string>("hi");
    const c = new Holder<Box<number>>(new Box<number>(9));
    puts(a.show());
    puts(b.get());
    puts(c.get().show());
    puts(a.twice().toString());`, `
native class Box<T>
{
    v: T;
    constructor(v: T) { this.v = v; }
    get(): T { return this.v; }
    show(): string { return this.v.toString(); }
    twice(): number { return 2; }
}
native class Holder<T>
{
    v: T;
    constructor(v: T) { this.v = v; }
    get(): T { return this.v; }
}`));
        assert.equal(out, '4\nhi\n9\n2\n');
    });

    it('static property write and this-calls dispatch virtually', () =>
    {
        const out = runProgram(program(`
    Counter.count = 5;
    puts(new Dog().run().toString());
    puts(Counter.count.toString());`, `
native class Counter { static count: number = 0; }
native class Animal
{
    name(): number { return 1; }
    run(): number { Counter.count = Counter.count + 1; return this.name(); }
}
native class Dog extends Animal { name(): number { return 2; } }`));
        assert.equal(out, '2\n6\n');
    });

    it('accessors are inherited', () =>
    {
        const out = runProgram(program(`
    const d = new Child();
    d.size = 4;
    puts(d.size.toString());`, `
native class Base
{
    _n: number = 0;
    get size(): number { return this._n * 2; }
    set size(v: number) { this._n = v; }
}
native class Child extends Base { }`));
        assert.equal(out, '8\n');
    });

    it('super.method() calls the base implementation', () =>
    {
        const out = runProgram(program(`
    puts(new Dog().speak().toString());
    puts(new Animal().speak().toString());`, `
native class Animal { speak(): number { return 1; } }
native class Dog extends Animal { speak(): number { return super.speak() + 10; } }`));
        assert.equal(out, '11\n1\n');
    });
});
