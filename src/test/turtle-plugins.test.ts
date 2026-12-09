/**
 * Turtle Graphics Plugin Tests
 * 
 * Tests the Turtle statement plugins integrated with the existing compiler.
 * 
 * Run with: node --test dist/test/turtle-plugins.test.js
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';

import { Compiler } from '../compiler/compiler.js';
import { ParseContext, Parser, StringCursor } from '../parser/parser.js';
import { TurtleExtension } from './turtle/config.js';
import { BaseExtension, LLVMExtension, MathExtension, TypeScriptExtension } from '../extensions/index.js';
import type { ForwardStatement } from './turtle/forward.js';
import type { RepeatStatement } from './turtle/repeat.js';
import { ExtensionLoader, type Extension } from '../compiler/index.js';
import { formatAnalysisError, llvmSerialize, type Located } from '../index.js';
import { type LLVMIRModule, type LLVMIRType } from '../llvm-adapter/llvm-ir-ast.js';
import { DefaultPipelineContext } from '../pipeline/context.js';

const loader = new ExtensionLoader<LLVMIRType>();
// Register base extensions for parsing numbers and basic statements
for (const ext of [BaseExtension, MathExtension, TypeScriptExtension, LLVMExtension])
{
    loader.registerExtension(ext);
}

// Register Turtle plugins before tests
loader.registerExtension(TurtleExtension as Extension<LLVMIRType>);
const parser = new Parser({ loader }, /[a-zA-Z_]\w*/, /;/g)
loader.registerPlugin(parser);

// parser caches matches per (file, offset): every parse needs its own name
let parseCounter = 0;

function createStatementParseContext(): ParseContext
{
    return new ParseContext(`memory:${++parseCounter}`);
}

describe('Turtle Statement Plugins', () =>
{
    let compiler: Compiler<LLVMIRType, LLVMIRModule>;

    beforeEach(() =>
    {
        compiler = new Compiler({ isScript: true, loader, phases: ['parse', 'emit'] });
    });

    describe('Forward Command', () =>
    {
        it('should parse forward with number', () =>
        {
            const source = new StringCursor('forward 100;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
            assert.ok(stmt.success && stmt.output);
            assert.ok('statementKind' in stmt.output);
            assert.strictEqual(stmt.output.statementKind, 'custom');
            assert.strictEqual((stmt.output as Located & (ForwardStatement)).customKind, 'turtle-forward');
        });

        it('should parse fd shorthand', () =>
        {
            const source = new StringCursor('fd 50;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
            assert.ok(stmt.success && stmt.output);
            assert.ok('statementKind' in stmt.output);
            assert.strictEqual(stmt.output.statementKind, 'custom');
            assert.strictEqual((stmt.output as Located & (ForwardStatement)).customKind, 'turtle-forward');
        });

        it('should parse forward with expression', () =>
        {
            const source = new StringCursor('forward 10 + 20;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
            assert.ok(stmt.success && stmt.output);
            assert.ok('statementKind' in stmt.output);
            assert.strictEqual((stmt.output as Located & (ForwardStatement)).customKind, 'turtle-forward');
        });
    });

    describe('Backward Command', () =>
    {
        it('should parse backward', () =>
        {
            const source = new StringCursor('backward 75;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
            assert.ok(stmt.success && stmt.output);
            assert.ok('statementKind' in stmt.output);
            assert.strictEqual(stmt.output.statementKind, 'custom');
        });

        it('should parse bk shorthand', () =>
        {
            const source = new StringCursor('bk 25;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt.success);
            assert.ok('statementKind' in stmt.output!);
        });
    });

    describe('Turn Commands', () =>
    {
        it('should parse right', () =>
        {
            const source = new StringCursor('right 90;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
            assert.ok(stmt.success && stmt.output);
            assert.ok('statementKind' in stmt.output);
            assert.strictEqual(stmt.output.statementKind, 'custom');
        });

        it('should parse rt shorthand', () =>
        {
            const source = new StringCursor('rt 45;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
        });

        it('should parse left', () =>
        {
            const source = new StringCursor('left 90;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
        });

        it('should parse lt shorthand', () =>
        {
            const source = new StringCursor('lt 45;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
        });
    });

    describe('Pen Commands', () =>
    {
        it('should parse penup', () =>
        {
            const source = new StringCursor('penup;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt.success);
            assert.ok('statementKind' in stmt.output!);
            assert.strictEqual(stmt.output.statementKind, 'custom');
        });

        it('should parse pu shorthand', () =>
        {
            const source = new StringCursor('pu;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt.success);
        });

        it('should parse pendown', () =>
        {
            const source = new StringCursor('pendown;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
        });

        it('should parse pd shorthand', () =>
        {
            const source = new StringCursor('pd;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
        });

        it('should parse pencolor', () =>
        {
            const source = new StringCursor('pencolor red;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
        });
    });

    describe('Home Command', () =>
    {
        it('should parse home', () =>
        {
            const source = new StringCursor('home;');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
            assert.ok(stmt.success && stmt.output);
            assert.ok('statementKind' in stmt.output);
            assert.strictEqual(stmt.output.statementKind, 'custom');
        });
    });

    describe('Repeat Command', () =>
    {
        it('should parse repeat with body', () =>
        {
            const source = new StringCursor('repeat 4 { forward 100; right 90; }');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
            assert.ok(stmt.success && stmt.output);
            assert.ok('statementKind' in stmt.output);
            assert.strictEqual(stmt.output.statementKind, 'custom');
            assert.strictEqual((stmt.output as Located & (RepeatStatement)).customKind, 'turtle-repeat');

            const repeat = stmt.output as Located & (RepeatStatement);
            assert.strictEqual(repeat.body.length, 2);
        });

        it('should parse nested repeat', () =>
        {
            const source = new StringCursor('repeat 3 { repeat 4 { fd 50; rt 90; } rt 120; }');
            const stmt = parser.parseStatement(source, createStatementParseContext(), 1);

            assert.ok(stmt);
            assert.ok(stmt.success && stmt.output);
            const outer = stmt.output as Located & (RepeatStatement);
            assert.strictEqual(outer.body.length, 2);

            const inner = outer.body[0] as Located & (RepeatStatement);
            assert.strictEqual(inner.customKind, 'turtle-repeat');
            assert.strictEqual(inner.body.length, 2);
        });
    });

    describe('Program Parsing', () =>
    {
        it('should parse a square program', () =>
        {
            const source = new StringCursor(`
                repeat 4 {
                    forward 100;
                    right 90;
                }
            `);

            const program = parser.parseProgram(source, createStatementParseContext());
            assert.ok(program.success && program.output);
            assert.strictEqual(program.output.statements.length, 1);
        });

        it('should parse multiple statements', () =>
        {
            const source = new StringCursor(`
                pencolor red;
                forward 100;
                right 90;
                forward 50;
            `);

            const program = parser.parseProgram(source, createStatementParseContext());
            assert.ok(program.success && program.output);
            assert.strictEqual(program.output.statements.length, 4);
        });

        it('should parse a complex turtle program', () =>
        {
            const source = new StringCursor(`
                pencolor blue;
                repeat 5 {
                    forward 100;
                    right 144;
                }
                penup;
                forward 200;
                pendown;
                home;
            `);

            const program = parser.parseProgram(source, createStatementParseContext());
            // pencolor, repeat, penup, forward, pendown, home = 6 statements
            assert.ok(program.success && program.output);
            assert.strictEqual(program.output.statements.length, 6);
        });
    });

    describe('Code Generation', () =>
    {
        it('should generate LLVM IR for forward', () =>
        {
            const result = compiler.compile('forward 100;');

            assert.ok(result.success, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output);
            const output = llvmSerialize(result.output, compiler.options.loader);
            assert.ok(output.success, `Serialization failed: ${output.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(output.output!.includes('turtle_forward'));
        });

        it('should generate LLVM IR for a square', () =>
        {
            const result = compiler.compile(`
                repeat 4 {
                    forward 100;
                    right 90;
                }
            `);

            assert.ok(result.success, `Compilation failed: ${result.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(result.output);
            const output = llvmSerialize(result.output, compiler.options.loader);
            assert.ok(output.success, `Serialization failed: ${output.diagnostics.map(x => formatAnalysisError(x)).join(', ')}`);
            assert.ok(output.output!.includes('turtle_forward'));
            assert.ok(output.output!.includes('turtle_right'));
        });
    });
});

describe('Turtle Plugin Configuration', () =>
{
    it('should have all expected plugins registered', () =>
    {
        assert.ok(TurtleExtension.plugins.length >= 9, 'Expected at least 9 plugins');
    });

    it('should have plugins with the right handlers', () =>
    {
        for (const plugin of TurtleExtension.plugins)
        {
            assert.ok('can_parse' in plugin && typeof plugin.can_parse === 'function');
            assert.ok('parse' in plugin && typeof plugin.parse === 'function');
            assert.ok('can_emit' in plugin && typeof plugin.can_emit === 'function');
            assert.ok('emit' in plugin && typeof plugin.emit === 'function');
        }
    });

    it('should include parser/emit capabilities', () =>
    {
        for (const plugin of TurtleExtension.plugins)
        {
            assert.ok('can_parse' in plugin);
            assert.ok('can_emit' in plugin);
        }
    });
});
