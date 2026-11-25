import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('class properties and message building', () =>
{
    it('readonly property with a boolean literal after methods', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Plugin { readonly isPostfix?: boolean; describe(): string }
class ArrayPlugin<K> implements Plugin
{
    readonly precedence = 100;

    describe(previous?: { name?: string }): string
    {
        const probe = { kind: 'typeRef', name: 'x' } satisfies { kind: string; name: string };
        const base = previous ? ('name' in previous && typeof previous.name === 'string' ? \`'\${previous.name}'\` : 'x') : '<none>';
        return \`matched after \${base}\`;
    }

    readonly isPostfix = true;
}
export function main(): i32
{
    const p = new ArrayPlugin();
    if (p.isPostfix) puts(p.describe({ name: 'T' }));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), "matched after 'T'");
    });

    it('template literal with a join of a member array and an optional number', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Op { precedence: number; associativity: string; parsingModes: string[] }
function describe(first: Op, minPrecedence?: number): string
{
    return \`(precedence \${first.precedence}, \${first.associativity}-associative, modes [\${first.parsingModes.join(', ')}]\${minPrecedence !== undefined ? \`, minPrecedence \${minPrecedence}\` : ''})\`;
}
export function main(): i32
{
    puts(describe({ precedence: 3, associativity: 'left', parsingModes: ['a', 'b'] }, 2));
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), '(precedence 3, left-associative, modes [a, b], minPrecedence 2)');
    });
});
