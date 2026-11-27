import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('members of an intersection of object types', () =>
{
    it('read with the declared type, not through an index signature', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Lite { get type(): string; }
type PhaseName = 'parse' | 'inferType' | 'emit';
type Base<N, C extends Lite = Lite> = {
    [phase in Exclude<PhaseName, 'emit'>]?: (value: number) => number
} & {
    operator: string,
    precedence: number,
    parsingModes: string[],
} & Lite & FunctionLike<N>;
interface FunctionLike<N> { kind: 'function'; parameters: N[]; }
type Infix<N, C extends Lite = Lite> = Base<N, C> & { type: 'infix', precedence: number, associativity: 'left' | 'right' };
type Prefix<N, C extends Lite = Lite> = Base<N, C> & { type: 'prefix', associativity: 'right' };
type Op<N, C extends Lite = Lite> = Infix<N, C> | Prefix<N, C>;
interface Group<N> { token: string; operators: Op<N>[]; }
class Matcher<N>
{
    constructor(private readonly groups: Group<N>[]) { }
    count(min: number): number
    {
        const matches = this.groups.map(group => ({ ...group, operators: group.operators.filter(op => op.type === 'infix' && op.precedence > min) }));
        return matches.filter(group => group.operators.length > 0).length;
    }
}

const ops: Op<string>[] = [
    { operator: '+', precedence: 60, parsingModes: ['expressions'], type: 'infix', associativity: 'left' },
    { operator: '!', precedence: 80, parsingModes: ['expressions'], type: 'prefix', associativity: 'right' },
];
export function main(): i32
{
    const infix = ops.filter(op => op.type === 'infix' && op.precedence > 1);
    if (infix.length === 1) puts("one"); else puts("not-one");
    const grouped = ops.filter(op => op.precedence > 70);
    if (grouped.length === 1) puts("high"); else puts("not-high");
    const matcher = new Matcher<string>([{ token: '+', operators: ops }]);
    if (matcher.count(1) === 1) puts("matched"); else puts("unmatched");
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'one\nhigh\nmatched');
    });
});
