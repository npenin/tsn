import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

// past a few entries `Map` / `Set` look keys up through a hash index: these cross that size
describe('Map / Set (hash index)', () =>
{
    it('string keys: every key found by content, through growth and overwrite', () =>
    {
        const out = runProgram(program(`
    const m = new Map<string, number>();
    for (let i = 0; i < 2000; i++) m.set("k" + i.toString(), i);
    for (let i = 0; i < 2000; i += 2) m.set("k" + i.toString(), i * 10);
    let sum = 0;
    for (let i = 0; i < 2000; i++) { const v: number = m.get("k" + i.toString()); sum = sum + v; }
    puts(m.size.toString());
    puts(sum.toString());
    if (!m.has("k2000") && !m.has("")) puts("misses");`));
        assert.equal(out, '2000\n10990000\nmisses\n');
    });

    it('multibyte string keys differing only in their last bytes stay distinct', () =>
    {
        const out = runProgram(program(`
    const m = new Map<string, number>();
    for (let i = 0; i < 200; i++) m.set("éééééééé" + i.toString(), i);
    let sum = 0;
    for (let i = 0; i < 200; i++) { const v: number = m.get("éééééééé" + i.toString()); sum = sum + v; }
    puts(m.size.toString());
    puts(sum.toString());
    if (!m.has("éééééééé200")) puts("misses");`));
        assert.equal(out, '200\n19900\nmisses\n');
    });

    it('number keys, including negative and fractional ones', () =>
    {
        const out = runProgram(program(`
    const s = new Set<number>();
    for (let i = 0; i < 3000; i++) s.add(i - 1500);
    for (let i = 0; i < 3000; i++) s.add(i - 1500);
    s.add(0.5);
    let found = 0;
    for (let i = 0; i < 3000; i++) if (s.has(i - 1500)) found++;
    puts(s.size.toString());
    puts(found.toString());
    if (s.has(0.5) && !s.has(1.5) && !s.has(1500)) puts("exact");`));
        assert.equal(out, '3001\n3000\nexact\n');
    });

    it('object keys compare by identity', () =>
    {
        const out = runProgram(program(`
    const keys: P[] = [];
    const m = new Map<P, number>();
    for (let i = 0; i < 200; i++) { const p = new P(); keys.push(p); m.set(p, i); }
    let sum = 0;
    for (let i = 0; i < keys.length; i++) { const v: number = m.get(keys[i]!); sum = sum + v; }
    puts(sum.toString());
    if (!m.has(new P())) puts("other object missing");`, 'class P { v: number = 0; }'));
        assert.equal(out, '19900\nother object missing\n');
    });

    it('delete, re-add and clear keep lookups and insertion order right', () =>
    {
        const out = runProgram(program(`
    const m = new Map<string, number>();
    for (let i = 0; i < 40; i++) m.set("k" + i.toString(), i);
    for (let i = 0; i < 40; i += 2) m.delete("k" + i.toString());
    m.set("k0", 100);
    let found = 0;
    for (let i = 0; i < 40; i++) if (m.has("k" + i.toString())) found++;
    puts(m.size.toString());
    puts(found.toString());
    let order = "";
    for (const key of m.keys()) order = order + key + " ";
    puts(order);
    m.clear();
    if (!m.has("k1")) puts("cleared");
    for (let i = 0; i < 20; i++) m.set("n" + i.toString(), i);
    puts(m.get("n19").toString());`));
        assert.equal(out, '21\n21\nk1 k3 k5 k7 k9 k11 k13 k15 k17 k19 k21 k23 k25 k27 k29 k31 k33 k35 k37 k39 k0 \ncleared\n19\n');
    });

    it('union of large sets', () =>
    {
        const out = runProgram(program(`
    const a = new Set<string>();
    const b = new Set<string>();
    for (let i = 0; i < 100; i++) a.add("v" + i.toString());
    for (let i = 50; i < 150; i++) b.add("v" + i.toString());
    const u = a.union(b);
    puts(u.size.toString());
    if (u.has("v0") && u.has("v149") && !u.has("v150")) puts("union");`));
        assert.equal(out, '150\nunion\n');
    });
});
