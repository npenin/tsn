import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('explicit type arguments on a call through an optional receiver', () =>
{
    it('type the result like a plain call', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Shape { name: string; }
interface Circle extends Shape { radius: number; }
type Shapes = Shape | Circle;
class Registry<K>
{
    items: Shapes[] = [];
    tag?: K;
    find<T extends Shapes = Shapes>(wanted: string): T[]
    {
        return this.items.filter(item => item.name === wanted) as T[];
    }
}
class User<N>
{
    private registry?: Registry<N> | undefined;
    attach(registry: Registry<N>): void { this.registry = registry; }
    big(): number
    {
        const found = this.registry?.find<Circle>('c');
        if (!found) return 0;
        return found.filter(circle => circle.radius > 1).length;
    }
    direct(registry: Registry<N>): number
    {
        return registry.find<Circle>('c').filter(circle => circle.radius > 1).length;
    }
}
export function main(): i32
{
    const registry = new Registry<string>();
    registry.items.push({ name: 'c', radius: 2 } as Circle);
    registry.items.push({ name: 'c', radius: 0.5 } as Circle);
    const user = new User<string>();
    user.attach(registry);
    if (user.direct(registry) === 1) puts("direct"); else puts("direct-wrong");
    if (user.big() === 1) puts("optional"); else puts("optional-wrong");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'direct\noptional');
    });
});
