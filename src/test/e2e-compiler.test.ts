// @ts-nocheck
/**
 * End-to-End Compiler Tests
 * 
 * Tests the full compilation pipeline from source code to LLVM IR.
 * Ensures the "turtle compiler" works correctly across different test cases.
 * 
 * Run with: node --test dist/test/e2e-compiler.test.js
 */

import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert';

import { Parser, StringCursor } from '../parser/parser.js';
import { BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension, LLVMExtension } from '../extensions/index.js';
import
{
    Compiler,
    CompilationTarget,
    ExtensionLoader,
    InfixOperatorPlugin,
} from '../compiler/index.js';
import { type LLVMCodeGenContext } from '../compiler/llvm/index.js';
import { BinaryExpression } from '../parser/expressions/binary-expression.js';
import type { ExpressionLite } from '../parser/expressions/expression.js';
import type { LLVMIRModule, LLVMIRType, LLVMIRValue } from '../llvm-adapter/llvm-ir-ast.js';
import { isValue } from '../llvm-adapter/llvm-ir-ast.js';
import type { Statement } from '../parser/statements/index.js';
import { augmentResults, type AnalysisResult } from '../shared/SemanticAnalyzer.js';
import { compileToLLVM as sharedCompileToLLVM } from '../shared/compile-to-llvm.js';
import type { CompilerResult } from '../compiler/llvm/emit-plugin.js';
import type { WalkerPlugin } from '../compiler/semantic/ast-walker-plugin.js';
import { DefaultPipelineContext } from '../pipeline/context.js';


/**
 * Note: The current compiler supports:
 * - Numeric literals (i32)
 * - Binary operators (+, -, *, /, %, comparisons, logical, bitwise)
 * - Return statements with expressions
 * - Variable declarations (parsing only - no identifier expression support yet)
 * 
 * Features NOT YET implemented:
 * - Identifier expressions (variable references)
 * - Function declarations
 * - Control flow (if/while/for) - requires identifier expressions
 */

// ============================================================================
// Test Power Operator Plugin (same as in power-operator.test.ts)
// ============================================================================

class TestPowerOperatorPlugin extends InfixOperatorPlugin<LLVMIRType>
{
    constructor()
    {
        super('**', 30, 'right');
        this.pluginTypes.push('emit');
    }

    emit(expression: BinaryExpression<ExpressionLite>, context: LLVMCodeGenContext, walker?: WalkerPlugin<LLVMIRType, LLVMCodeGenContext, ExpressionLite | Statement, CompilerResult>): CompilerResult<any>
    {
        const leftResult = walker?.handle(expression.left, context, walker);
        const rightResult = walker?.handle(expression.right, context, walker);
        if (!leftResult || !leftResult.success || !leftResult.output || !rightResult || !rightResult.success || !rightResult.output)
        {
            if (!leftResult?.output)
                return context.reportRecoverableError('Failed to emit left operand of power operator');
            if (!rightResult?.output)
                return context.reportRecoverableError('Failed to emit right operand of power operator');
            return augmentResults(augmentResults(context, leftResult), rightResult);
        }

        if (!isValue(leftResult.output))
            return context.reportRecoverableError('Expected left-hand side of power to be a value');
        if (!isValue(rightResult.output))
            return context.reportRecoverableError('Expected right-hand side of power to be a value');

        const left = leftResult.output as LLVMIRValue;
        const right = rightResult.output as LLVMIRValue;
        const type = context.getType(expression.left);

        if (!type)
            return context.reportRecoverableError('Failed to infer type for power operator');

        if (type.kind === 'i32' || type.kind === 'i64')
        {
            const floatLeft = context.nextSSA();
            const floatRight = context.nextSSA();
            const powResult = context.nextSSA();
            const intResult = context.nextSSA();
            const f64Type: LLVMIRType = { kind: 'double' };
            const powFunc: LLVMIRValue = { kind: 'var', name: 'llvm.pow.f64', type: { kind: 'function', returnType: f64Type, paramTypes: [f64Type, f64Type] } };

            context.currentBlock!.instructions.push(
                { kind: 'cast', op: 'sitofp', result: floatLeft, value: left, toType: f64Type },
                { kind: 'cast', op: 'sitofp', result: floatRight, value: right, toType: f64Type },
                { kind: 'call', result: powResult, func: powFunc, args: [{ kind: 'ssa', name: floatLeft, type: f64Type }, { kind: 'ssa', name: floatRight, type: f64Type }], type: f64Type },
                { kind: 'cast', op: 'fptosi', result: intResult, value: { kind: 'ssa', name: powResult, type: f64Type }, toType: type }
            );

            return { success: true, output: { kind: 'ssa' as const, name: intResult, type } as LLVMIRValue, errors: [], warnings: [] };
        }

        const ssa = context.nextSSA();
        const powFunc: LLVMIRValue = { kind: 'var', name: `llvm.pow.${type.kind}`, type: { kind: 'function', returnType: type, paramTypes: [type, type] } };
        context.currentBlock!.instructions.push(
            { kind: 'call', result: ssa, func: powFunc, args: [left, right], type }
        );
        return { success: true, output: { kind: 'ssa' as const, name: ssa, type } as LLVMIRValue, errors: [], warnings: [] };
    }
}

// ============================================================================
// Test Utilities
// ============================================================================

function initializeCompiler(): ExtensionLoader<LLVMIRType>
{
    const loader = new ExtensionLoader<LLVMIRType>(new Parser<LLVMIRType>({
        target: CompilationTarget.LLVM_IR,
        optimize: false,
        debug: false,
        isScript: true
    }));

    // Register all extensions
    for (const ext of [BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension])
    {
        loader.registerExtension(ext);
    }

    loader.registerExtension(LLVMExtension);
    return loader;
}

let loader: ExtensionLoader<LLVMIRType>;
function createStatementParseContext(): ParseContext
{
    return Object.assign(new DefaultPipelineContext('parse'), {
        currentMode: 'statements',
    });
}

function compileToLLVM(source: string): any
{
    const compiler = new Compiler<LLVMIRType, LLVMIRModule>(loader.parser.options, loader);
    return sharedCompileToLLVM(compiler, source);
}



// ============================================================================
// End-to-End Tests
// ============================================================================

describe('End-to-End Compiler Tests', () =>
{
    before(() =>
    {
        loader = initializeCompiler();
    });

    describe('Simple Expressions', () =>
    {
        it('should compile a function with an empty parameter list and explicit return type', () =>
        {
            const result = compileToLLVM('export function main(): i32 { return 42; }');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('define'), 'Missing function definition');
            assert.ok(result.output.includes('ret i32 42'), 'Missing return statement in output');
        });

        it('should compile a simple return statement with literal', () =>
        {
            const result = compileToLLVM('return 42;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('ret i32 42'), 'Missing return statement in output');
        });

        it('should compile addition expression', () =>
        {
            const result = compileToLLVM('return 2 + 3;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('add'), 'Missing add instruction');
            assert.ok(result.output.includes('ret i32'), 'Missing return statement');
        });

        it('should compile subtraction expression', () =>
        {
            const result = compileToLLVM('return 10 - 4;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('sub'), 'Missing sub instruction');
        });

        it('should compile multiplication expression', () =>
        {
            const result = compileToLLVM('return 3 * 4;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('mul'), 'Missing mul instruction');
        });

        it('should compile division expression', () =>
        {
            const result = compileToLLVM('return 12 / 4;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('sdiv'), 'Missing sdiv instruction');
        });

        it('should compile modulo expression', () =>
        {
            const result = compileToLLVM('return 10 % 3;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('srem'), 'Missing srem instruction');
        });

        it('should compile imported libc puts call with @-prefixed callee', () =>
        {
            const result = compileToLLVM(`import { puts } from 'std:libc';\nreturn puts("Hello world");`);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('declare i32 @puts(i8*)'), 'Missing puts declaration with @ prefix');
            assert.ok(result.output.includes('call i32 @puts('), 'Missing call to @puts');
        });

    });

    describe('Operator Precedence', () =>
    {
        it('should respect multiplication over addition: 2 + 3 * 4 = 14', () =>
        {
            // 2 + 3 * 4 should be parsed as 2 + (3 * 4) = 2 + 12 = 14
            const result = compileToLLVM('return 2 + 3 * 4;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            // The mul should appear before the add in the IR
            const mulIndex = result.output.indexOf('mul');
            const addIndex = result.output.indexOf('add');
            assert.ok(mulIndex >= 0, 'Missing mul instruction');
            assert.ok(addIndex >= 0, 'Missing add instruction');
            assert.ok(mulIndex < addIndex, 'Multiplication should be computed before addition');
        });

        it('should handle left associativity: 10 - 4 - 2 = 4', () =>
        {
            // 10 - 4 - 2 should be parsed as (10 - 4) - 2 = 6 - 2 = 4
            const result = compileToLLVM('return 10 - 4 - 2;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            // Should have two sub instructions
            const subMatches = result.output.match(/sub/g);
            assert.ok(subMatches && subMatches.length === 2, 'Should have two sub instructions');
        });

        it('should handle complex expression: 2 * 3 + 4 * 5 = 26', () =>
        {
            const result = compileToLLVM('return 2 * 3 + 4 * 5;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            // Should have two mul instructions and one add
            const mulMatches = result.output.match(/mul/g);
            const addMatches = result.output.match(/\badd\b/g);
            assert.ok(mulMatches && mulMatches.length === 2, 'Should have two mul instructions');
            assert.ok(addMatches && addMatches.length === 1, 'Should have one add instruction');
        });
    });

    describe('Comparison Operators', () =>
    {
        it('should compile less-than comparison', () =>
        {
            const result = compileToLLVM('return 3 < 5;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('icmp slt'), 'Missing icmp slt instruction');
        });

        it('should compile greater-than comparison', () =>
        {
            const result = compileToLLVM('return 5 > 3;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('icmp sgt'), 'Missing icmp sgt instruction');
        });

        it('should compile equality comparison', () =>
        {
            const result = compileToLLVM('return 5 == 5;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('icmp eq'), 'Missing icmp eq instruction');
        });

        it('should compile not-equal comparison', () =>
        {
            const result = compileToLLVM('return 3 != 5;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('icmp ne'), 'Missing icmp ne instruction');
        });

        it('should compile less-than-or-equal comparison', () =>
        {
            const result = compileToLLVM('return 3 <= 5;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('icmp sle'), 'Missing icmp sle instruction');
        });

        it('should compile greater-than-or-equal comparison', () =>
        {
            const result = compileToLLVM('return 5 >= 3;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('icmp sge'), 'Missing icmp sge instruction');
        });
    });

    describe('Logical Operators', () =>
    {
        it('should compile logical AND', () =>
        {
            const result = compileToLLVM('return 1 && 1;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('and'), 'Missing and instruction');
        });

        it('should compile logical OR', () =>
        {
            const result = compileToLLVM('return 0 || 1;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('or'), 'Missing or instruction');
        });
    });

    describe('Bitwise Operators', () =>
    {
        it('should compile bitwise AND', () =>
        {
            const result = compileToLLVM('return 5 & 3;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('and'), 'Missing and instruction');
        });

        it('should compile bitwise OR', () =>
        {
            const result = compileToLLVM('return 5 | 3;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('or'), 'Missing or instruction');
        });

        it('should compile bitwise XOR', () =>
        {
            const result = compileToLLVM('return 5 ^ 3;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('xor'), 'Missing xor instruction');
        });
    });

    describe('Variable Declarations', () =>
    {
        // Note: Variable declarations parse correctly, but identifier expressions
        // are not yet implemented, so we can't reference variables in expressions.

        it('should parse variable declaration', () =>
        {
            // Only test parsing - can't test full compilation until identifier expressions work
            const compiler = new Compiler({ target: CompilationTarget.LLVM_IR }, loader, loader.parser);
            const cursor = new StringCursor('let x = 10;');
            const program = compiler.parser.parseProgram(cursor, createStatementParseContext());

            assert.strictEqual(program.statements.length, 1);
            assert.strictEqual(program.statements[0]!.statementKind, 'variable-declaration');
        });

        it('should parse variable with expression initializer', () =>
        {
            const compiler = new Compiler({ target: CompilationTarget.LLVM_IR }, loader, loader.parser);
            const cursor = new StringCursor('let x = 2 + 3;');
            const program = compiler.parser.parseProgram(cursor, createStatementParseContext());

            assert.strictEqual(program.statements.length, 1);
            assert.strictEqual(program.statements[0]!.statementKind, 'variable-declaration');
        });

        it('should parse multiple variable declarations in one statement', () =>
        {
            const compiler = new Compiler({ target: CompilationTarget.LLVM_IR }, loader, loader.parser);
            const cursor = new StringCursor('let x = 10, y: number = 20;');
            const program = compiler.parser.parseProgram(cursor, createStatementParseContext());

            assert.strictEqual(program.statements.length, 2);
            assert.strictEqual((program.statements[0] as any).name, 'x');
            assert.strictEqual((program.statements[1] as any).name, 'y');
        });

        it('should flatten multiple declarations inside a block', () =>
        {
            const compiler = new Compiler({ target: CompilationTarget.LLVM_IR }, loader, loader.parser);
            const cursor = new StringCursor('{ let x = 10, y = 20; }');
            const program = compiler.parser.parseProgram(cursor, createStatementParseContext());
            const block = program.statements[0] as any;

            assert.strictEqual(block.statementKind, 'block');
            assert.strictEqual(block.statements.length, 2);
            assert.strictEqual(block.statements[0].name, 'x');
            assert.strictEqual(block.statements[1].name, 'y');
        });

        it('should compile simple variable declaration and usage', () =>
        {
            const result = compileToLLVM('let x = 10; return x;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('alloca'), 'Missing alloca instruction for variable');
            assert.ok(result.output.includes('store'), 'Missing store instruction');
            assert.ok(result.output.includes('load'), 'Missing load instruction');
        });

        it('should compile compound assignment on variable', () =>
        {
            const result = compileToLLVM('let x = 10; x += 5; return x;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('add i32'), 'Missing add instruction for +=');
            assert.ok(result.output.includes('store i32'), 'Missing store instruction for updated variable');
        });
    });

    describe('Function Declarations', () =>
    {
        // Note: Function declarations parse, but the body parsing may fail if it contains
        // identifier expressions. Testing with just numeric expressions for now.

        it('should infer function return type from return statement', () =>
        {
            const result = compileToLLVM('fn main() { return 0; }');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('define i32 @main'), 'Missing inferred i32 return type for function');
            assert.ok(result.output.includes('ret i32 0'), 'Missing typed return instruction');
        });

        it('should compile simple function declaration', () =>
        {
            const result = compileToLLVM('fn main() : i32 { return 0; }');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('define'), 'Missing define keyword');
            assert.ok(result.output.includes('@main'), 'Missing main function');
            assert.ok(result.output.includes('ret'), 'Missing return');
        });

        it('should compile function with computation', () =>
        {
            const result = compileToLLVM('fn main() : i32 { let x = 10; return x; }');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('define'), 'Missing define keyword');
            assert.ok(result.output.includes('alloca'), 'Missing alloca instruction');
        });
    });

    describe('Control Flow - If Statements', () =>
    {
        // Note: Control flow requires identifier expressions to work with variables in conditions
        // These tests are skipped until identifier expression plugin is implemented

        it('should compile simple if statement', () =>
        {
            const result = compileToLLVM(`
                let x = 1;
                if (x) {
                    return 1;
                }
                return 0;
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('br'), 'Missing branch instruction');
        });

        it('should compile if-else statement', () =>
        {
            const result = compileToLLVM(`
                let x = 0;
                if (x) {
                    return 1;
                } else {
                    return 2;
                }
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            // Should have branch instructions for both paths
            const brMatches = result.output.match(/\bbr\b/g);
            assert.ok(brMatches && brMatches.length >= 1, 'Should have branch instructions');
        });

        it('should compile if with literal condition', () =>
        {
            // This tests if statement with a literal condition (no identifier needed)
            const result = compileToLLVM(`
                if (1) {
                    return 42;
                }
                return 0;
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
        });
    });

    describe('Control Flow - While Loops', () =>
    {
        it('should compile simple while loop', () =>
        {
            const result = compileToLLVM(`
                let i = 0;
                while (i < 10) {
                    i = i + 1;
                }
                return i;
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('br'), 'Missing branch instruction');
            assert.ok(result.output.includes('icmp'), 'Missing comparison instruction');
        });

        it('should compile while with literal condition', () =>
        {
            // This tests while with a literal (will be infinite loop but syntactically correct)
            const result = compileToLLVM(`
                while (0) {
                    return 1;
                }
                return 0;
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
        });
    });

    describe('Control Flow - For Loops', () =>
    {
        it('should compile simple for loop', () =>
        {
            const result = compileToLLVM(`
                let sum = 0;
                for (let i = 0; i < 5; i = i + 1) {
                    sum = sum + i;
                }
                return sum;
            `);

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('br'), 'Missing branch instruction');
        });
    });

    describe('Error Handling', () =>
    {
        it('should report syntax error for invalid code', () =>
        {
            const result = compileToLLVM('return +++');

            assert.strictEqual(result.success, false, 'Should fail on invalid syntax');
            assert.ok(result.errors.length > 0, 'Should have error messages');
        });

        it('should report error for unclosed parentheses', () =>
        {
            const result = compileToLLVM('return (1 + 2;');

            assert.strictEqual(result.success, false, 'Should fail on unclosed parentheses');
            assert.ok(result.errors.length > 0, 'Should have error messages');
        });
    });

    describe('Module Structure', () =>
    {
        it('should generate valid LLVM module structure', () =>
        {
            const result = compileToLLVM('return 0;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');

            // Check for module structure
            assert.ok(result.output.includes('define'), 'Missing function definition');
            assert.ok(result.output.includes('ret'), 'Missing return');
        });

        it('should generate main function when compiling statements', () =>
        {
            const result = compileToLLVM('return 42;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            // The compiler wraps top-level statements in a main function
            assert.ok(result.output.includes('@main'), 'Missing main function');
        });
    });
});

// ============================================================================
// Power Operator Extension Tests (E2E)
// ============================================================================

describe('Power Operator Extension (E2E)', () =>
{
    beforeEach(() =>
    {
        loader = initializeCompiler();
        // Register power operator extension
        loader.registerPlugin(new TestPowerOperatorPlugin());
    });

    describe('Basic Power Operations', () =>
    {
        it('should compile 2 ** 3', () =>
        {
            const result = compileToLLVM('return 2 ** 3;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('llvm.pow'), 'Missing pow intrinsic call');
        });

        it('should compile power with variables', () =>
        {
            const result = compileToLLVM('let base = 2; let exp = 3; return base ** exp;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            assert.ok(result.output.includes('llvm.pow'), 'Missing pow intrinsic call');
        });
    });

    describe('Power Operator Precedence', () =>
    {
        it('should parse 1 + 2 ** 3 as 1 + (2 ** 3)', () =>
        {
            const result = compileToLLVM('return 1 + 2 ** 3;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            // Power should be computed before addition
            const powIndex = result.output.indexOf('llvm.pow');
            const addIndex = result.output.indexOf('add');
            assert.ok(powIndex >= 0, 'Missing pow intrinsic');
            assert.ok(addIndex >= 0, 'Missing add instruction');
            assert.ok(powIndex < addIndex, 'Power should be computed before addition');
        });

        it('should handle right associativity: 2 ** 3 ** 2', () =>
        {
            const result = compileToLLVM('return 2 ** 3 ** 2;');

            assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
            assert.ok(result.output, 'No output generated');
            // Should have two pow calls
            const powMatches = result.output.match(/llvm\.pow/g);
            assert.ok(powMatches && powMatches.length === 2, 'Should have two pow intrinsic calls');
        });
    });
});

// ============================================================================
// Integration Tests (Complex Programs)
// ============================================================================

// ============================================================================
// Complex Program Integration Tests (require identifier expressions)
// ============================================================================

describe('Complex Program Integration Tests', () =>
{
    before(() =>
    {
        loader = initializeCompiler();
    });


    // Note: All complex program tests require identifier expressions to work with variables
    // These are skipped until the identifier expression plugin is implemented

    it('should compile factorial-like iteration', () =>
    {
        const source = `
            let result = 1;
            let n = 5;
            while (n > 0) {
                result = result * n;
                n = n - 1;
            }
            return result;
        `;

        const result = compileToLLVM(source);

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');
    });

    it('should compile sum of first N numbers', () =>
    {
        const source = `
            let sum = 0;
            for (let i = 1; i <= 10; i = i + 1) {
                sum = sum + i;
            }
            return sum;
        `;

        const result = compileToLLVM(source);

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');
    });

    it('should compile nested conditionals', () =>
    {
        const source = `
            let x = 10;
            let y = 5;
            if (x > y) {
                if (x > 15) {
                    return 1;
                } else {
                    return 2;
                }
            } else {
                return 3;
            }
        `;

        const result = compileToLLVM(source);

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');
    });

    it('should compile mixed arithmetic and comparison', () =>
    {
        const source = `
            let a = 2 * 3 + 4;
            let b = 10 - 2 * 3;
            if (a > b) {
                return a;
            } else {
                return b;
            }
        `;

        const result = compileToLLVM(source);

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');
    });

    it('should compile countdown loop', () =>
    {
        const source = `
            let count = 10;
            while (count > 0) {
                count = count - 1;
            }
            return count;
        `;

        const result = compileToLLVM(source);

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');
    });

    // Test that works with current capabilities (literals only)
    it('should compile complex expression without variables', () =>
    {
        // Complex arithmetic with only literals (no parentheses since they're not yet supported)
        const result = compileToLLVM('return 2 + 3 * 4 - 10 / 2;');

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');
    });

    it('should compile parenthesized expression', () =>
    {
        // Parenthesized expression (not yet implemented)
        const result = compileToLLVM('return (2 + 3) * 4;');

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');
    });

    it('should respect parentheses in arithmetic precedence', () =>
    {
        const result = compileToLLVM('return (2 + 3) * 4;');

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');
        assert.ok(result.output.includes('add i32 2, 3'), 'Missing addition for parenthesized expression');
        assert.ok(result.output.includes('mul i32'), 'Missing multiplication after parenthesized addition');
    });

    it('should handle nested parentheses in math expressions', () =>
    {
        const result = compileToLLVM('return (2 + 3) * (4 + 5);');

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');
        const addMatches = result.output.match(/\badd i32\b/g);
        assert.ok(addMatches && addMatches.length >= 2, 'Expected two additions for nested parentheses');
        assert.ok(result.output.includes('mul i32'), 'Missing multiplication of parenthesized sums');
    });

    it('should assign different SSA per function scope for same identifier', () =>
    {
        const source = `
            fn foo() : i32 { let x = 1; return x; }
            fn bar() : i32 { let x = 2; return x; }
        `;

        const result = compileToLLVM(source);

        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
        assert.ok(result.output, 'No output generated');

        const output = result.output ?? '';
        const fooBody = output.split('define i32 @foo() {')[1]?.split('}')[0];
        const barBody = output.split('define i32 @bar() {')[1]?.split('}')[0];

        assert.ok(fooBody, 'Missing foo function output');
        assert.ok(barBody, 'Missing bar function output');

        const fooAlloca = fooBody?.match(/(%\d+) = alloca i32/);
        const barAlloca = barBody?.match(/(%\d+) = alloca i32/);

        assert.ok(fooAlloca && fooAlloca[1], 'Missing alloca for foo variable');
        assert.ok(barAlloca && barAlloca[1], 'Missing alloca for bar variable');
        assert.notStrictEqual(fooAlloca?.[1], barAlloca?.[1], 'Expected different SSA registers per function');
    });
});

// ============================================================================
// Regression Tests (Based on .lang files in project)
// ============================================================================

describe('Regression Tests (from .lang files)', () =>
{
    before(() =>
    {
        loader = initializeCompiler();
        // Register power operator for precedence-test4 through precedence-test7
        loader.registerPlugin(new TestPowerOperatorPlugin());
    });

    it('precedence-test.lang: return 2 + 3 * 4', () =>
    {
        const result = compileToLLVM('return 2 + 3 * 4;');
        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
    });

    it('precedence-test2.lang: return 10 - 4 - 2', () =>
    {
        const result = compileToLLVM('return 10 - 4 - 2;');
        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
    });

    it('precedence-test3.lang: return 2 * 3 + 4 * 5', () =>
    {
        const result = compileToLLVM('return 2 * 3 + 4 * 5;');
        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
    });

    it('precedence-test4.lang: return 1 + 2 ** 3', () =>
    {
        const result = compileToLLVM('return 1 + 2 ** 3;');
        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
    });

    it('precedence-test5.lang: return 2 ** 3 ** 2', () =>
    {
        const result = compileToLLVM('return 2 ** 3 ** 2;');
        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
    });

    it('precedence-test6.lang: return 2 ** 2 ** 2', () =>
    {
        const result = compileToLLVM('return 2 ** 2 ** 2;');
        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
    });

    it('precedence-test7.lang: return 2 ** 1 ** 3', () =>
    {
        const result = compileToLLVM('return 2 ** 1 ** 3;');
        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
    });

    it('source.lang: function with variable', () =>
    {
        const result = compileToLLVM('fn main() : i32 { let x = 10; return x; }');
        assert.strictEqual(result.success, true, `Compilation failed: ${result.errors.map(e => e.message).join(', ')}`);
    });
});
