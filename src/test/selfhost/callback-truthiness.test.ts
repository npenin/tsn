import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runProgram } from './run-program.js';

describe('a callback whose boolean result is a value of another type', () =>
{
    it('is tested for truth', () =>
    {
        const out = runProgram(`
import { puts } from 'std:libc';
interface Part { name: string; type?: { kind: string }; count?: number; }
function yes(v: boolean): void { if (v) puts('yes'); else puts('no'); }
export function main(): i32
{
    const full: Part[] = [{ name: 'a', type: { kind: 'x' }, count: 1 }, { name: 'b', type: { kind: 'y' }, count: 2 }];
    const holes: Part[] = [{ name: '', count: 0 }];
    yes(full.every(p => p.type));
    yes(holes.every(p => p.type));
    yes(holes.some(p => p.name));
    yes(holes.some(p => p.count));
    yes(full.filter(p => p.type).length === 2);
    yes(full.find(p => p.type) !== undefined);
    yes(full.findIndex(p => { if (p.count) return p.name; return undefined; }) === 0);
    return 0 as i32;
}
`);
        assert.strictEqual(out.trim(), 'yes\nno\nno\nno\nyes\nyes\nyes');
    });
});
