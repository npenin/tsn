import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

// A parameter typed by its default (`level = 0`) used to be `unknown` in the hoisted signature: callers boxed the argument
// for a function that takes a double, which only printed the right answer by chance (and looped forever when optimized).
describe('calls to a function with an unannotated defaulted parameter', () =>
{
    it('pass the type the definition takes, from recursive and earlier callers', () =>
    {
        const out = runProgram(`
function seven(): number { return 7; }
function early(): number { return computed(1); }
function computed(n: number, extra = seven()): number { if (n > 1) return computed(n - 1, extra + 1); return n + extra; }
function depth(level = 0): number { if (level > 2) return level; return depth(level + 1); }
function tag(n: number, suffix = "!"): string { if (n > 0) return tag(n - 1, suffix + "?"); return suffix; }
export function main(): i32
{
    console.log(\`\${early()} \${computed(3)} \${computed(3, 1)} \${depth()} \${tag(2)}\`);
    return 0 as i32;
}
`);
        assert.equal(out, '8 10 4 3 !??\n');
    });
});
