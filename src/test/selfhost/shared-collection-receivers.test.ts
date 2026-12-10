import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

// A `Map<string, number>` is the shared `Map` class, whose methods take boxes: a call on it must box its arguments however
// the receiver was reached (found when the natively built compiler numbered every label of a module 0).
describe('calls on a Map reached through a ternary or a possibly absent value', () =>
{
    it('a map chosen by a ternary is the map itself', () =>
    {
        const out = runProgram(`
const stack: Map<string, number>[] = [];
const shared: Map<string, number> = new Map();

function next(name: string): number
{
    const counters = stack.length > 0 ? stack[stack.length - 1]! : shared;
    const value = counters.get(name) ?? 0;
    counters.set(name, value + 1);
    return value;
}

export function main(): i32
{
    console.log(next('if') + ',' + next('if') + ',' + next('label'));
    stack.push(new Map());
    console.log(next('if') + ',' + next('if'));
    return 0 as i32;
}
`, {});
        assert.equal(out, '0,1,0\n0,1\n');
    });

    it('a map typed by an alias, also chosen by a ternary (`type Counters = Map<string, number>`)', () =>
    {
        const out = runProgram(`
type Counters = Map<string, number>;
const stack: Counters[] = [];
const shared: Counters = new Map();

function next(name: string): number
{
    const counters = stack.length > 0 ? stack[stack.length - 1]! : shared;
    const value = counters.get(name) ?? 0;
    counters.set(name, value + 1);
    return value;
}

export function main(): i32
{
    const c = shared;
    c.set('x', 7);
    console.log(next('if') + ',' + next('if') + ':' + shared.get('x'));
    stack.push(new Map());
    console.log(next('if') + ',' + next('if'));
    return 0 as i32;
}
`, {});
        assert.equal(out, '0,1:7\n0,1\n');
    });

    it('a map read as Map | undefined is written through', () =>
    {
        const out = runProgram(`
const all = new Map<string, Map<string, number>>();

export function main(): i32
{
    let counters = all.get('a');
    if (!counters)
        all.set('a', counters = new Map());
    counters.set('if', 1);
    const again = all.get('a');
    if (again)
        again.set('else', 2);
    console.log(all.get('a')!.get('if') + ':' + all.get('a')!.get('else'));
    return 0 as i32;
}
`, {});
        assert.equal(out, '1:2\n');
    });
});
