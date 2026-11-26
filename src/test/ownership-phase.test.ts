/**
 * Where the `ownership` phase lands in the pipeline when the ownership extension is loaded with the LLVM one.
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-phase.test.js
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Parser } from '../parser/parser.js';
import { BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension, LLVMExtension, OwnershipExtension } from '../extensions/index.js';
import { Compiler, CompilationTarget, ExtensionLoader } from '../compiler/index.js';
import type { LLVMIRType, LLVMIRModule } from '../llvm-adapter/llvm-ir-ast.js';

function phasesOf(extensions: any[]): string[]
{
    const loader = new ExtensionLoader<LLVMIRType>();
    for (const ext of extensions)
        loader.registerExtension(ext);
    const parser = new Parser<LLVMIRType>({ target: CompilationTarget.LLVM_IR, debug: false, isScript: false, loader });
    loader.registerPlugin(parser);
    const compiler = new Compiler<LLVMIRType, LLVMIRModule>(parser.options);
    return [...compiler.options.phases];
}

const front = [BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension];
const base = [...front, LLVMExtension];

describe('ownership phase ordering', () =>
{
    it('is not part of the pipeline without the extension', () =>
    {
        assert.ok(!phasesOf(base).includes('ownership'));
    });

    it('the LLVM backend starts after the before-target anchor, with or without ownership', () =>
    {
        const phases = phasesOf(base);
        assert.equal(phases.indexOf('before-target'), phases.indexOf('inferType') + 1, phases.join(' > '));
        assert.equal(phases.indexOf('llvm-lower'), phases.indexOf('before-target') + 1, phases.join(' > '));
    });

    it('runs right after inferType and before the anchor, so before every backend phase', () =>
    {
        const phases = phasesOf([...base, OwnershipExtension]);
        const at = (name: string) => phases.indexOf(name);
        assert.equal(at('ownership'), at('inferType') + 1, phases.join(' > '));
        assert.equal(at('before-target'), at('ownership') + 1, phases.join(' > '));
        assert.equal(at('llvm-lower'), at('before-target') + 1, phases.join(' > '));
        assert.ok(at('ownership') < at('emit'), phases.join(' > '));
    });

    it('does not depend on registration order', () =>
    {
        const before = phasesOf([OwnershipExtension, ...base]);
        const after = phasesOf([...base, OwnershipExtension]);
        assert.deepEqual(before, after);
    });

    it('names no backend phase: without a backend the pipeline has no llvm phase', () =>
    {
        const phases = phasesOf([...front, OwnershipExtension]);
        assert.ok(phases.includes('ownership'), phases.join(' > '));
        assert.ok(!phases.some(phase => phase.startsWith('llvm')), phases.join(' > '));
        assert.ok(phases.indexOf('ownership') < phases.indexOf('before-target'), phases.join(' > '));
    });

    it('keeps the other phases in their relative order', () =>
    {
        const without = phasesOf(base).filter(phase => phase !== 'ownership');
        const withOwnership = phasesOf([...base, OwnershipExtension]).filter(phase => phase !== 'ownership');
        assert.deepEqual(withOwnership, without);
    });

    it('prints the order (informational)', () =>
    {
        console.log('phases:', phasesOf([...base, OwnershipExtension]).join(' > '));
    });
});
