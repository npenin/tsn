import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from './run-program.js';

const program = (body: string, extra = ''): string => `import { puts } from 'std:libc';\n${extra}\nexport function main(): i32\n{\n${body}\n    return 0 as i32;\n}\n`;

// past a few properties an object looks names up through a hash index: these cross that size
describe('object properties (hash index)', () =>
{
    it('computed names: found by content through growth and overwrite, own order kept', () =>
    {
        const out = runProgram(program(`
    const o: Record<string, string> = {};
    for (let i = 0; i < 500; i++) o["k" + i.toString()] = "v" + i.toString();
    for (let i = 0; i < 500; i += 2) o["k" + i.toString()] = "w" + i.toString();
    let right = 0;
    for (let i = 0; i < 500; i++)
        if (o["k" + i.toString()] === (i % 2 === 0 ? "w" : "v") + i.toString()) right++;
    puts(right.toString());
    const names = Object.keys(o);
    puts(names.length.toString());
    puts(names[0] + " " + names[499]);
    if (!o["k500"] && !o[""]) puts("misses");`));
        assert.equal(out, '500\n500\nk0 k499\nmisses\n');
    });

    it('delete and re-add keep lookups and order right', () =>
    {
        const out = runProgram(program(`
    const o: Record<string, string> = {};
    for (let i = 0; i < 40; i++) o["k" + i.toString()] = "v";
    for (let i = 0; i < 40; i += 2) delete o["k" + i.toString()];
    o["k0"] = "again";
    let found = 0;
    for (let n = 0; n < 3; n++)
        for (let i = 0; i < 40; i++) if (o["k" + i.toString()]) found++;
    puts(found.toString());
    let order = "";
    for (const name of Object.keys(o)) order = order + name + " ";
    puts(order);`));
        assert.equal(out, '63\nk1 k3 k5 k7 k9 k11 k13 k15 k17 k19 k21 k23 k25 k27 k29 k31 k33 k35 k37 k39 k0 \n');
    });

    it('a class with many fields and methods, read through the prototype chain', () =>
    {
        const names = Array.from({ length: 40 }, (_, i) => i);
        const fields = names.map(i => `f${i}: number = ${i};`).join(' ');
        const methods = names.map(i => `m${i}(): number { return this.f${i}; }`).join(' ');
        const calls = names.map(i => `sum = sum + o.m${i}();`).join(' ');
        const out = runProgram(program(`
    const o = new Child();
    let sum = 0;
    for (let n = 0; n < 50; n++) { ${calls} }
    puts(sum.toString());`, `class Wide { ${fields} ${methods} }\nclass Child extends Wide { extra: number = 1; }`));
        assert.equal(out, '39000\n');
    });
});
