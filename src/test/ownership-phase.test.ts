/**
 * Where the `ownership` phase lands in the pipeline: it belongs to the LLVM extension.
 * Run with: pnpm build && node --enable-source-maps --test dist/test/ownership-phase.test.js
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Parser } from '../parser/parser.js';
import { BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension, LLVMExtension } from '../extensions/index.js';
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

describe('ownership phase ordering', () =>
{
    it('is not part of the pipeline without the LLVM backend', () =>
    {
        assert.ok(!phasesOf(front).includes('ownership'));
    });

    it('runs right after inferType and before the anchor the backend starts from', () =>
    {
        const phases = phasesOf([...front, LLVMExtension]);
        const at = (name: string) => phases.indexOf(name);
        assert.equal(at('ownership'), at('inferType') + 1, phases.join(' > '));
        assert.equal(at('before-target'), at('ownership') + 1, phases.join(' > '));
        assert.equal(at('llvm-lower'), at('before-target') + 1, phases.join(' > '));
        assert.ok(at('ownership') < at('emit'), phases.join(' > '));
    });
});
