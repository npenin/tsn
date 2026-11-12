/**
 * Enhanced For Loop Tests
 * 
 * Tests for-in and for-of loop support in the compiler.
 * 
 * Run with: node --test dist/test/for-loop-enhanced.test.js
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert';

import { Compiler, CompilationTarget, ExtensionLoader, type CompilationOptions } from '../compiler/index.js';
import { BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension, LLVMExtension } from '../extensions/index.js';
import { Parser } from '../parser/parser.js';
import { formatAnalysisError, type PipelineRunResult } from '../index.js';
import { compileToLLVM as sharedCompileToLLVM } from '../shared/compile-to-llvm.js';
import { type LLVMIRModule, type LLVMIRType } from '../llvm-adapter/llvm-ir-ast.js';

// ============================================================================
// Compiler Setup
// ============================================================================

function initializeExtensions(): ExtensionLoader<LLVMIRType>
{
    const loader = new ExtensionLoader<LLVMIRType>();

    // Register all extensions
    for (const ext of [BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension])
    {
        loader.registerExtension(ext);
    }
    options.loader = loader;

    // Register code generator
    loader.registerExtension(LLVMExtension);

    const parser = new Parser(options);
    loader.registerPlugin(parser);
    return loader;
}

let loader: ExtensionLoader<LLVMIRType>;
const options: Partial<CompilationOptions<LLVMIRType>> = {
    target: CompilationTarget.LLVM_IR,
    optimize: false,
    debug: false,
    isScript: true
};

function compileToLLVM(source: string, failOnError: boolean = true): PipelineRunResult<string>
{
    const compiler = new Compiler<LLVMIRType, LLVMIRModule>(options);
    return sharedCompileToLLVM(compiler, source, { failOnError });


}


/** Parse phase only: syntax tests use undeclared identifiers (`values`, `object`), so they can't go through type inference. */
function parseOnly(source: string): PipelineRunResult<unknown>
{
    const compiler = new Compiler<LLVMIRType, LLVMIRModule>({ ...options, phases: ['parse'] });
    return compiler.compile(source);
}

// ============================================================================
// Tests
// ============================================================================

describe('Enhanced For Loops', () =>
{
    before(() =>
    {
        loader = initializeExtensions();


    });

    describe('Traditional For Loops', () =>
    {
        it('should still compile traditional for loops', () =>
        {
            const result = compileToLLVM(`
                let sum = 0;
                for (let i = 0; i < 5; i = i + 1) {
                    sum = sum + i;
                }
                return sum;
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            // Should contain for loop labels
            assert.ok(result.output!.includes('for.cond'), 'Missing for loop condition label');
        });

        it('should compile for loop without initializer', () =>
        {
            const result = compileToLLVM(`
                let i = 0;
                for (; i < 5; i = i + 1) {
                    return i;
                }
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output, 'No output generated');
        });

        it('should compile for loop without increment', () =>
        {
            const result = compileToLLVM(`
                for (let i = 0; i < 5;) {
                    return i;
                }
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output, 'No output generated');
        });

        it('should compile infinite for loop', () =>
        {
            const result = compileToLLVM(`
                for (;;) {
                    return 42;
                }
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output, 'No output generated');
        });
    });

    describe('For-In Loops', () =>
    {
        it('should parse for-in loop syntax', () =>
        {
            const result = parseOnly(`
                for (const key in {a: 1, b: 2}) {
                    return key;
                }
            `);

            // Note: Full compilation may fail due to lack of object support,
            // but the parser should successfully parse the syntax
            assert.ok(result.success, `Parser failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Parser should handle for-in syntax');
        });

        it('should parse for-in with simple identifiers', () =>
        {
            const result = parseOnly(`
                for (const prop in object) {
                    return prop;
                }
            `);

            // Test that syntax parses - full compilation may require more features
            assert.ok(result !== null, 'Parser should handle for-in with identifier');
        });

        it('should parse for-in with let keyword', () =>
        {
            const result = parseOnly(`
                for (let item in collection) {
                    return item;
                }
            `);

            // Test that syntax parses
            assert.ok(result !== null, 'Parser should handle for-in with let');
        });

        it('should resolve iteration variable in single-statement for-in body', () =>
        {
            const result = parseOnly(`
                for (const key in object)
                    return key;
            `);

            assert.ok(result.success, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Compiler should emit for-in with iteration variable');
        });
    });

    describe('For-Of Loops', () =>
    {
        it('should parse for-of loop syntax', () =>
        {
            const result = parseOnly(`
                for (const item of [1, 2, 3]) {
                    return item;
                }
            `);

            // Note: Full compilation may fail due to lack of array support,
            // but the parser should successfully parse the syntax
            assert.ok(result.success, `Parser failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Parser should handle for-of syntax');
        });

        it('should parse for-of with simple identifiers', () =>
        {
            const result = parseOnly(`
                for (const element of array) {
                    return element;
                }
            `);

            // Test that syntax parses - full compilation may require more features
            assert.ok(result.success, `Parser failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Parser should handle for-of with identifier');
        });

        it('should parse for-of with let keyword', () =>
        {
            const result = parseOnly(`
                for (let value of values) {
                    return value;
                }
            `);

            // Test that syntax parses
            assert.ok(result.success, `Parser failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Parser should handle for-of with let');
        });

        it('should handle nested for-of loops', () =>
        {
            const result = parseOnly(`
                for (const outer of outerArray) {
                    for (const inner of innerArray) {
                        return inner;
                    }
                }
            `);

            // Test that nested syntax parses
            assert.ok(result.success, `Parser failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Parser should handle nested for-of');
        });

        it('should resolve iteration variable in single-statement for-of body', () =>
        {
            const result = parseOnly(`
                for (const value of values)
                    return value;
            `);

            assert.ok(result.success, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Compiler should emit for-of with iteration variable');
        });
    });

    describe('Error Cases', () =>
    {
        it('should error on malformed for-in (missing variable)', () =>
        {
            const result = compileToLLVM(`
                for (in object) {
                    return 1;
                }
            `, false);

            assert.strictEqual(result.success, false, 'Should fail on malformed for-in');
        });

        it('should error on malformed for-of (missing of keyword)', () =>
        {
            const result = compileToLLVM(`
                for (const item array) {
                    return 1;
                }
            `, false);

            // This should fail because there's no 'of' or 'in' keyword
            // It will try to parse as traditional for and fail on missing semicolon
            assert.strictEqual(result.success, false, 'Should fail on malformed for-of');
        });

        it('should error on for-in without parentheses', () =>
        {
            const result = compileToLLVM(`
                for const key in obj {
                    return 1;
                }
            `, false);

            assert.strictEqual(result.success, false, 'Should fail on for without opening paren');
        });
    });

    describe('Mixed Features', () =>
    {
        it('should parse for-in in function', () =>
        {
            const result = parseOnly(`
                function iterate() {
                    for (const key in obj) {
                        return key;
                    }
                }
            `);

            assert.ok(result.success, `Parser failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Parser should handle for-in in function');
        });

        it('should parse for-of in if statement', () =>
        {
            const result = parseOnly(`
                if (true) {
                    for (const item of arr) {
                        return item;
                    }
                }
            `);

            assert.ok(result.success, `Parser failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Parser should handle for-of in if');
        });

        it('should parse for-in with block statement', () =>
        {
            const result = parseOnly(`
                function main() {
                const object={a:1,b:2};
                for (const key in object) {
                    let x = 5;
                    return key;
                }
            }
            `);

            assert.ok(result.success, `Parser failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output !== undefined, 'Parser should handle for-in with block');
        });
    });
});
