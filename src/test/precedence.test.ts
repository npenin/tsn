/**
 * Operator Precedence Tests
 * 
 * Tests Pratt parsing with correct operator precedence and associativity.
 * Run with: node --test dist/test/precedence.test.js
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert';

import { Parser, StringCursor } from '../parser/parser.js';
import { BaseExtension, CoreStatementsExtension, MathExtension, LogicExtension } from '../extensions/index.js';
import { BinaryExpression } from '../parser/expressions/binary-expression.js';
import { AssignmentExpression } from '../parser/expressions/assignment-expression.js';
import { ExtensionLoader } from '../shared/extension-loader.js';
import { DefaultPipelineContext } from '../pipeline/context.js';
import { formatAnalysisError, type ParseContext } from '../pipeline/types.js';

function createExpressionParseContext(): ParseContext
{
    return Object.assign(new DefaultPipelineContext('parse'), {
        currentMode: 'expressions',
    });
}

describe('Operator Precedence', () =>
{
    let loader: ExtensionLoader<string>;
    let parser: Parser<string>;

    before(() =>
    {
        // Clear and register extensions
        loader = new ExtensionLoader();
        for (const ext of [BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension])
        {
            loader.registerExtension(ext);
        }
        parser = new Parser({ loader });
        loader.registerPlugin(parser);
    });

    describe('Multiplication vs Addition', () =>
    {
        it('should parse 2 + 3 * 4 as 2 + (3 * 4)', () =>
        {
            const cursor = new StringCursor('2 + 3 * 4');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // Should be: BinaryExpression(2, +, BinaryExpression(3, *, 4))
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '+');
            assert.ok(ast.right instanceof BinaryExpression);
            assert.strictEqual((ast.right as BinaryExpression).operator, '*');
        });

        it('should parse 2 * 3 + 4 as (2 * 3) + 4', () =>
        {
            const cursor = new StringCursor('2 * 3 + 4');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // Should be: BinaryExpression(BinaryExpression(2, *, 3), +, 4)
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '+');
            assert.ok(ast.left instanceof BinaryExpression);
            assert.strictEqual((ast.left as BinaryExpression).operator, '*');
        });

        it('should parse 2 * 3 + 4 * 5 as (2 * 3) + (4 * 5)', () =>
        {
            const cursor = new StringCursor('2 * 3 + 4 * 5');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // Should be: BinaryExpression(BinaryExpression(2, *, 3), +, BinaryExpression(4, *, 5))
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '+');
            assert.ok(ast.left instanceof BinaryExpression);
            assert.strictEqual((ast.left as BinaryExpression).operator, '*');
            assert.ok(ast.right instanceof BinaryExpression);
            assert.strictEqual((ast.right as BinaryExpression).operator, '*');
        });
    });

    describe('Left Associativity', () =>
    {
        it('should parse 10 - 4 - 2 as (10 - 4) - 2', () =>
        {
            const cursor = new StringCursor('10 - 4 - 2');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // Should be: BinaryExpression(BinaryExpression(10, -, 4), -, 2)
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '-');
            assert.ok(ast.left instanceof BinaryExpression);
            assert.strictEqual((ast.left as BinaryExpression).operator, '-');
        });

        it('should parse 1 + 2 + 3 as (1 + 2) + 3', () =>
        {
            const cursor = new StringCursor('1 + 2 + 3');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // Should be: BinaryExpression(BinaryExpression(1, +, 2), +, 3)
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '+');
            assert.ok(ast.left instanceof BinaryExpression);
            assert.strictEqual((ast.left as BinaryExpression).operator, '+');
        });

        it('should parse 8 / 4 / 2 as (8 / 4) / 2', () =>
        {
            const cursor = new StringCursor('8 / 4 / 2');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // Should be: BinaryExpression(BinaryExpression(8, /, 4), /, 2)
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '/');
            assert.ok(ast.left instanceof BinaryExpression);
            assert.strictEqual((ast.left as BinaryExpression).operator, '/');
        });
    });

    describe('Comparison and Logical Operators', () =>
    {
        it('should parse 1 + 2 == 3 as (1 + 2) == 3', () =>
        {
            const cursor = new StringCursor('1 + 2 == 3');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // Comparison has lower precedence than addition
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '==');
            assert.ok(ast.left instanceof BinaryExpression);
            assert.strictEqual((ast.left as BinaryExpression).operator, '+');
        });

        it('should parse 1 < 2 && 3 < 4 correctly', () =>
        {
            const cursor = new StringCursor('1 < 2 && 3 < 4');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // && has lower precedence than <
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '&&');
            assert.ok(ast.left instanceof BinaryExpression);
            assert.strictEqual((ast.left as BinaryExpression).operator, '<');
            assert.ok(ast.right instanceof BinaryExpression);
            assert.strictEqual((ast.right as BinaryExpression).operator, '<');
        });

        it('should parse a || b && c as a || (b && c)', () =>
        {
            const cursor = new StringCursor('1 || 2 && 3');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // && has higher precedence than ||
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '||');
            assert.ok(ast.right instanceof BinaryExpression);
            assert.strictEqual((ast.right as BinaryExpression).operator, '&&');
        });
    });

    describe('Complex Expressions', () =>
    {
        it('should handle multiple precedence levels', () =>
        {
            const cursor = new StringCursor('1 + 2 * 3 == 7');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            // Should be: (1 + (2 * 3)) == 7
            assert.ok(ast instanceof BinaryExpression);
            assert.strictEqual(ast.operator, '==');

            const leftExpr = ast.left as BinaryExpression;
            assert.ok(leftExpr instanceof BinaryExpression);
            assert.strictEqual(leftExpr.operator, '+');
            assert.ok(leftExpr.right instanceof BinaryExpression);
            assert.strictEqual((leftExpr.right as BinaryExpression).operator, '*');
        });
    });

    describe('Assignment Operators', () =>
    {
        it('should parse compound arithmetic assignment: a += 2', () =>
        {
            const cursor = new StringCursor('a += 2');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            assert.ok(ast instanceof AssignmentExpression);
            assert.ok(ast.right.type === 'binary');
            assert.ok((ast.right as BinaryExpression).operator === '+');
        });

        it('should parse logical assignment: a ||= b', () =>
        {
            const cursor = new StringCursor('a ||= b');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;


            assert.ok(ast instanceof AssignmentExpression);
            assert.ok(ast.right.type === 'binary');
            assert.ok((ast.right as BinaryExpression).operator === '||');
        });

        it('should parse null-coalescing assignment: a ??= b', () =>
        {
            const cursor = new StringCursor('a ??= b');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;

            assert.ok(ast instanceof AssignmentExpression);
            assert.ok(ast.right.type === 'binary');
            assert.ok((ast.right as BinaryExpression).operator === '??');
        });

        it('should keep assignment right-associative: a += b *= c', () =>
        {
            const cursor = new StringCursor('a += b *= c');
            const result = parser.parseExpression(cursor, createExpressionParseContext());
            if (!result.success)
                assert.fail(result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
            const ast = result.output;
            assert.ok(ast instanceof AssignmentExpression);
            assert.strictEqual(ast.right.type, 'assign');

            const nested = ast.right as AssignmentExpression;
            assert.strictEqual(nested.right.type, 'binary');
            assert.strictEqual((nested.right as BinaryExpression).operator, '*');
        });
    });
});
