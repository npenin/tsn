/**
 * Class Implementation Tests
 * 
 * Tests the class declaration plugin to ensure proper LLVM IR generation
 * for classes with fields and methods.
 * 
 * Run with: pnpm build && node --enable-source-maps --test dist/test/class.test.js
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert';

import { Parser } from '../parser/parser.js';
import { BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension, LLVMExtension } from '../extensions/index.js';
import
{
    Compiler,
    CompilationTarget,
    ExtensionLoader,
    type Extension
} from '../compiler/index.js';
import { formatAnalysisError } from '../index.js';
import type { LLVMIRType } from '../llvm-adapter/llvm-ir-ast.js';
import type { LLVMOutput } from '../compiler/llvm/index.js';

describe('Class Implementation', () =>
{
    let compiler: Compiler<LLVMIRType, LLVMOutput>;
    let parser: Parser<LLVMIRType>;
    let loader: ExtensionLoader<LLVMIRType>;
    before(() =>
    {
        loader = new ExtensionLoader<LLVMIRType>();
        // Register all necessary extensions
        for (const ext of [BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension])
            loader.registerExtension(ext);

        // Register LLVM code generator
        loader.registerExtension(LLVMExtension);
        parser = new Parser<LLVMIRType>({
            target: CompilationTarget.LLVM_IR,
            debug: false,
            isScript: false,
            loader,
            phases: ['parse', 'inferType', 'emit', 'llvm-serialize']
        });
        loader.registerPlugin(parser);
    });

    it('should compile a simple class with fields and methods', () =>
    {
        const source = `
            import {printf } from 'std:libc';

            class Person {
                public name: string
                public age: i32

                constructor(n: string, a: i32) {
                    this.name = n;
                    this.age = a;
                }

                public greet(): void {
                    printf("Hello from " + this.name);
                }
            }
        `;

        compiler = new Compiler(parser.options);

        const result = compiler.compile(source);

        assert(result.success, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
        assert(result.output, 'No code generated');
        const output = result.output as unknown as string;

        // Check that the struct type is defined
        assert(output.includes('%class.Person'), 'Class struct type not generated');

        // Check that the constructor function is defined
        assert(output.includes('Person.constructor'), 'Constructor function not generated');

        // Check that the method is defined
        assert(output.includes('Person.greet'), 'Method function not generated');

        console.log('Generated LLVM IR for class:');
        console.log(output);
    });

    it('should compile a class with multiple methods', () =>
    {
        const source = `
            class Calculator {
                public value: i32

                constructor(v: i32) {
                    this.value = v;
                }

                public add(x: i32): i32 {
                    return this.value + x;
                }

                public multiply(x: i32): i32 {
                    return this.value * x;
                }
            }
        `;

        const compiler = new Compiler({
            target: CompilationTarget.LLVM_IR,
            debug: false,
            isScript: false,
            loader,
            phases: ['parse', 'inferType', 'emit', 'llvm-serialize']
        });

        const result = compiler.compile(source);

        assert(result.success, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
        assert(result.output, 'No code generated');
        const output = result.output as unknown as string;

        // Check that the struct type is defined
        assert(output.includes('%class.Calculator'), 'Class struct type not generated');

        // Check that both methods are defined
        assert(output.includes('Calculator.add'), 'add method not generated');
        assert(output.includes('Calculator.multiply'), 'multiply method not generated');

        console.log('\nGenerated LLVM IR for Calculator class:');
        console.log(output);
    });

    it('should generate correct function signatures for class methods', () =>
    {
        const source = `
            class Point {
                public x: i32
                public y: i32

                constructor(px: i32, py: i32) {
                    this.x = px;
                    this.y = py;
                }

                public distance() {
                    return 0;
                }
            }
        `;

        const compiler = new Compiler({
            target: CompilationTarget.LLVM_IR,
            debug: false,
            isScript: false,
            loader,
            phases: ['parse', 'inferType', 'emit', 'llvm-serialize']
        });

        const result = compiler.compile(source);

        assert(result.success, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
        assert(result.output, 'No code generated');
        const output = result.output as unknown as string;

        // Check struct definition with 2 fields
        assert(output.includes('%class.Point = type { i32, i32 }'),
            'Struct should have two i32 fields');

        // Check that constructor has correct parameters (self + 2 params)
        const constructorMatch = output.match(/define void @Point\.constructor\(%class\.Point\* %this, i32 %px, i32 %py\)/);
        assert(constructorMatch, 'Constructor function signature not found - expected: define void @Point.constructor(%class.Point*, i32, i32)');

        // Check that method has correct parameters (only self)
        const methodMatch = output.match(/define i32 @Point\.distance\(%class\.Point\* %this\)/);
        assert(methodMatch, 'Method function signature not found - expected: define void @Point.distance(%class.Point*)');

        console.log('\nGenerated LLVM IR for Point class:');
        console.log(output);
    });
});
