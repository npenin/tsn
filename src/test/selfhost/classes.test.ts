import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

describe('classes (runtime)', () =>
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
});
