/**
 * Typing rewrites the tree (a cast leaves it, `'a' + n` becomes a call): typing it a second time must still work.
 * Run with: pnpm build && node --enable-source-maps --test dist/test/cast-reinference.test.js
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Parser } from '../parser/parser.js';
import { BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension } from '../extensions/index.js';
import { Compiler, ExtensionLoader } from '../compiler/index.js';
import { ImportResolverAnalyzer } from '../compiler/semantic/plugins/resolve-import/root.js';
import type { LLVMIRType } from '../llvm-adapter/llvm-ir-ast.js';

// one set of extensions for the file: a phase belongs to the loader it was first run with
const loader = new ExtensionLoader<LLVMIRType>();
for (const extension of [BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension])
    loader.registerExtension(extension);
const compiler = new Compiler<any, any>({ ...(loader as any).options, loader, target: 'compiler/llvm' } as any);
const parser = new Parser<any>(compiler.options);
loader.registerPlugin(parser as any);
loader.initializeOptions(compiler.options);

/** the diagnostics of typing `source` twice */
function typedTwice(source: string)
{
    const file = join(mkdtempSync(join(tmpdir(), 'twice-')), 'twice.tsn');
    writeFileSync(file, source);
    // the pipeline stops after inference, which runs twice over the same tree
    (compiler.options as any).phases = ['parse', 'resolveImport', 'inferType', 'inferType'];
    return ImportResolverAnalyzer.importModule(file, compiler.options).diagnostics;
}

describe('a tree typed twice', () =>
{
    it('keeps the type of the outer cast of `x as ptr as number[]`', () =>
    {
        assert.deepEqual(typedTwice(`export function count(items: number[]): number { const raw = items as ptr as number[]; return raw.length; }`), []);
    });

    it('types the call written for a number added to a string, or turned into one', () =>
    {
        assert.deepEqual(typedTwice('export function pair(a: number, b: number): string { return `${a}:${b}`; }'), []);
        assert.deepEqual(typedTwice('export function one(b: number): string { return b.toString(); }'), []);
    });

    it('narrows again in the cases of a `switch` on a string, which became comparisons', () =>
    {
        assert.deepEqual(typedTwice(`
interface E { kind: 'enum'; members: Map<string, number>; }
interface U { kind: 'union'; members: string[]; }
export function size(t: E | U): number
{
    switch (t.kind)
    {
        case 'union':
            return t.members.length;
    }
    return 0;
}`), []);
    });
});
